-- Модуль ImportLegacy.sql — транзакционный перенос исходных публикаций и изображений.
-- Run through DatabaseTool, which passes the normalized input as @Payload.
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;

DECLARE @LockResult int;
EXEC @LockResult = sys.sp_getapplock @Resource = N'ZaryaWebsite/legacy-import',
    @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 30000;
IF @LockResult < 0 THROW 51101, 'Could not acquire the legacy import lock.', 1;

SELECT Id COLLATE Latin1_General_100_BIN2 AS Id, FileName, Mime, Size, CONVERT(binary(32), Digest, 2) AS Digest
INTO #Assets
FROM OPENJSON(@Payload, '$.Assets') WITH (
    Id nvarchar(128), FileName nvarchar(260), Mime varchar(32), Size int, Digest varchar(64)
);

DECLARE @Problem nvarchar(2048);
SELECT TOP (1) @Problem = CONCAT(N'Conflicting image: ', source.Id)
FROM #Assets AS source
JOIN media.Asset AS asset WITH (UPDLOCK, HOLDLOCK)
    ON asset.PublicId = source.Id OR asset.StorageKey = source.FileName COLLATE Latin1_General_100_BIN2
WHERE asset.PublicId <> source.Id OR asset.StorageKey <> source.FileName COLLATE Latin1_General_100_BIN2
   OR asset.OriginalFileName COLLATE Latin1_General_100_BIN2 <> source.FileName COLLATE Latin1_General_100_BIN2
   OR asset.MimeType <> source.Mime OR asset.SizeBytes <> source.Size
   OR asset.Sha256 <> source.Digest OR asset.[State] <> 'ready';
IF @Problem IS NOT NULL THROW 51102, @Problem, 1;

INSERT media.Asset (PublicId, OriginalFileName, StorageKey, MimeType, SizeBytes, Sha256, [State])
SELECT source.Id, source.FileName, source.FileName, source.Mime, source.Size, source.Digest, 'ready'
FROM #Assets AS source
WHERE NOT EXISTS (SELECT 1 FROM media.Asset WITH (UPDLOCK, HOLDLOCK) WHERE PublicId = source.Id);

DECLARE @DefaultCover bigint = (SELECT AssetId FROM media.Asset WHERE PublicId = N'news-default');
IF EXISTS (SELECT 1 FROM media.PublicSettings WITH (UPDLOCK, HOLDLOCK) WHERE SettingsId = 1 AND DefaultNewsCoverId <> @DefaultCover)
    THROW 51103, 'The existing default news cover differs from the legacy default.', 1;
IF NOT EXISTS (SELECT 1 FROM media.PublicSettings WITH (UPDLOCK, HOLDLOCK) WHERE SettingsId = 1)
    INSERT media.PublicSettings (SettingsId, DefaultNewsCoverId) VALUES (1, @DefaultCover);

CREATE TABLE #Input (
    Kind varchar(8) NOT NULL, Id nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL,
    Title nvarchar(max), Summary nvarchar(max), CoverId bigint,
    PublishedAt datetime2(3), EditedAt datetime2(3), Published bit NOT NULL, CommentsEnabled bit NOT NULL,
    Body nvarchar(max), CoverAlt nvarchar(max), CoverCaption nvarchar(max), Version nvarchar(max),
    ReleaseDate date, Sections nvarchar(max), InlineIds nvarchar(max), Digest binary(32) NOT NULL, Revision nvarchar(max),
    PRIMARY KEY (Kind, Id)
);

INSERT #Input (
    Kind, Id, Title, Summary, CoverId, PublishedAt, EditedAt, Published, CommentsEnabled,
    Body, CoverAlt, CoverCaption, Version, ReleaseDate, Sections, InlineIds, Digest, Revision
)
SELECT data.Kind, data.Id, data.Title, data.Summary,
       cover.AssetId AS CoverId, data.PublishedAt, data.EditedAt, data.Published, data.CommentsEnabled,
       data.Body, data.CoverAlt, data.CoverCaption, data.Version, data.ReleaseDate, data.Sections, data.InlineIds,
       CONVERT(binary(32), entry.Digest, 2) AS Digest, entry.Revision
FROM OPENJSON(@Payload, '$.Publications') WITH (Data nvarchar(max) AS JSON, Digest varchar(64), Revision nvarchar(max) AS JSON) AS entry
CROSS APPLY OPENJSON(entry.Data) WITH (
    Kind varchar(8), Id nvarchar(128), Title nvarchar(max), Summary nvarchar(max), CoverId nvarchar(128),
    PublishedAt datetime2(3), EditedAt datetime2(3), Published bit, CommentsEnabled bit, Body nvarchar(max),
    CoverAlt nvarchar(max), CoverCaption nvarchar(max), Version nvarchar(max), ReleaseDate date,
    Sections nvarchar(max) AS JSON, InlineIds nvarchar(max) AS JSON
) AS data
LEFT JOIN media.Asset AS cover ON cover.PublicId = data.CoverId COLLATE Latin1_General_100_BIN2;

SELECT TOP (1) @Problem = CONCAT(N'Conflicting publication: ', source.Kind, N'/', source.Id COLLATE DATABASE_DEFAULT)
FROM #Input AS source
JOIN content.Material AS material WITH (UPDLOCK, HOLDLOCK) ON material.Kind = source.Kind AND material.PublicId = source.Id
LEFT JOIN ops.LegacyPublicationImport AS imported ON imported.MaterialId = material.MaterialId
WHERE imported.MaterialId IS NULL OR imported.SourceDigest <> source.Digest OR material.EditVersion <> 1
   OR material.[Status] <> CASE WHEN source.Published = 1 THEN 'published' ELSE 'draft' END;
IF @Problem IS NOT NULL THROW 51104, @Problem, 1;

DECLARE @Inserted TABLE (MaterialId bigint, Kind varchar(8), PublicId nvarchar(128) COLLATE Latin1_General_100_BIN2);
INSERT content.Material (Kind, PublicId, [Status], CommentsEnabled, FirstPublishedAtUtc)
OUTPUT inserted.MaterialId, inserted.Kind, inserted.PublicId INTO @Inserted
SELECT source.Kind, source.Id, CASE WHEN source.Published = 1 THEN 'published' ELSE 'draft' END,
       source.CommentsEnabled, source.PublishedAt
FROM #Input AS source
WHERE NOT EXISTS (
    SELECT 1 FROM content.Material WITH (UPDLOCK, HOLDLOCK) WHERE Kind = source.Kind AND PublicId = source.Id
);

SELECT allocated.MaterialId, source.*, CONVERT(char(1), CASE WHEN source.Published = 1 THEN 'P' ELSE 'D' END)
       COLLATE Latin1_General_100_BIN2 AS Slot
INTO #New
FROM @Inserted AS allocated JOIN #Input AS source ON source.Kind = allocated.Kind AND source.Id = allocated.PublicId;

INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId, SavedAtUtc, EditedAtUtc)
SELECT MaterialId, Slot, Title, Summary, CoverId, COALESCE(EditedAt, PublishedAt, SYSUTCDATETIME()), EditedAt FROM #New;

INSERT content.News (MaterialId)
SELECT MaterialId FROM #New WHERE Kind = 'news';

INSERT content.NewsContent (MaterialId, Slot, BodyMarkdown, CoverAlt, CoverCaption)
SELECT MaterialId, Slot, Body, CoverAlt, CoverCaption FROM #New WHERE Kind = 'news';

INSERT content.UpdateContent (MaterialId, Slot, VersionLabel, ReleaseDate)
SELECT MaterialId, Slot, Version, ReleaseDate FROM #New WHERE Kind = 'update';

INSERT content.UpdateSection (MaterialId, Slot, SectionCode, BodyMarkdown)
SELECT material.MaterialId, material.Slot, section.Code, section.Body
FROM #New AS material
CROSS APPLY OPENJSON(material.Sections) WITH (
    NewFeatures nvarchar(max), Changes nvarchar(max), Fixes nvarchar(max), Balance nvarchar(max)
) AS details
CROSS APPLY (VALUES ('newFeatures', details.NewFeatures), ('changes', details.Changes),
    ('fixes', details.Fixes), ('balance', details.Balance)) AS section(Code, Body)
WHERE material.Kind = 'update' AND section.Body IS NOT NULL;

INSERT content.InlineMedia (MaterialId, Slot, AssetId)
SELECT material.MaterialId, material.Slot, asset.AssetId
FROM #New AS material CROSS APPLY OPENJSON(material.InlineIds) AS image
JOIN media.Asset AS asset ON asset.PublicId = image.[value] COLLATE Latin1_General_100_BIN2
WHERE material.Kind = 'news';

INSERT content.Revision (MaterialId, RevisionNo, PublicId, CreatedAtUtc)
SELECT MaterialId, 1, CONVERT(nvarchar(36), NEWID()), PublishedAt FROM #New WHERE Published = 1;

INSERT content.RevisionChange (MaterialId, RevisionNo, FieldPath, ChangeKind, AfterValue)
SELECT material.MaterialId, 1, field.[key], 'added', field.[value]
FROM #New AS material CROSS APPLY OPENJSON(material.Revision) AS field
WHERE material.Published = 1;

INSERT content.RevisionMedia (MaterialId, RevisionNo, AssetId, UsageKind)
SELECT MaterialId, 1, CoverId, 'cover' FROM #New WHERE Published = 1 AND CoverId IS NOT NULL
UNION ALL
SELECT material.MaterialId, 1, image.AssetId, 'inline'
FROM #New AS material JOIN content.InlineMedia AS image ON image.MaterialId = material.MaterialId AND image.Slot = 'P'
WHERE material.Published = 1;

INSERT ops.LegacyPublicationImport (MaterialId, SourceDigest)
SELECT MaterialId, Digest FROM #New;
COMMIT TRANSACTION;
