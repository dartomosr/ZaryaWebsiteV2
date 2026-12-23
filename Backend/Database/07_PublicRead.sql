-- Модуль 07_PublicRead.sql — публичная выдача материалов.
USE [ZaryaWebsite];
GO

IF COL_LENGTH(N'content.MaterialContent', N'EditedAtUtc') IS NULL
    ALTER TABLE content.MaterialContent ADD EditedAtUtc datetime2(3) NULL;
GO

IF OBJECT_ID(N'ops.LegacyPublicationImport', N'U') IS NULL
BEGIN
    CREATE TABLE ops.LegacyPublicationImport (
        MaterialId bigint NOT NULL CONSTRAINT PK_LegacyPublicationImport PRIMARY KEY
            CONSTRAINT FK_LegacyPublicationImport_Material REFERENCES content.Material(MaterialId) ON DELETE CASCADE,
        SourceDigest binary(32) NOT NULL
    );
END;
GO

CREATE OR ALTER VIEW content.v_PublicMaterial
AS
SELECT material.MaterialId, material.Kind, material.PublicId, snapshot.Title, snapshot.Summary,
       material.FirstPublishedAtUtc AS PublishedAtUtc, snapshot.EditedAtUtc, material.CommentsEnabled,
       cover.PublicId AS CoverImageId
FROM content.Material AS material
JOIN content.MaterialContent AS snapshot ON snapshot.MaterialId = material.MaterialId AND snapshot.Slot = 'P'
LEFT JOIN media.Asset AS cover ON cover.AssetId = snapshot.CoverMediaId AND cover.[State] = 'ready'
WHERE material.[Status] = 'published' AND material.FirstPublishedAtUtc <= SYSUTCDATETIME();
GO

CREATE OR ALTER VIEW content.v_PublicNews
AS
SELECT material.PublicId, material.Title, material.Summary, material.PublishedAtUtc,
       material.EditedAtUtc, material.CommentsEnabled, material.CoverImageId,
       fallback.PublicId AS DefaultCoverImageId, news.BodyMarkdown, news.CoverAlt, news.CoverCaption
FROM content.v_PublicMaterial AS material
JOIN content.NewsContent AS news ON news.MaterialId = material.MaterialId AND news.Slot = 'P'
LEFT JOIN media.PublicSettings AS settings ON settings.SettingsId = 1
LEFT JOIN media.Asset AS fallback ON fallback.AssetId = settings.DefaultNewsCoverId AND fallback.[State] = 'ready'
WHERE material.Kind = 'news';
GO

CREATE OR ALTER VIEW content.v_PublicUpdate
AS
SELECT material.PublicId, material.Title, material.Summary, material.PublishedAtUtc,
       material.EditedAtUtc, material.CommentsEnabled, material.CoverImageId,
       version.VersionLabel, version.ReleaseDate, sections.NewFeatures, sections.Changes,
       sections.Fixes, sections.Balance
FROM content.v_PublicMaterial AS material
JOIN content.UpdateContent AS version ON version.MaterialId = material.MaterialId AND version.Slot = 'P'
OUTER APPLY (
    SELECT MAX(CASE WHEN SectionCode = 'newFeatures' THEN BodyMarkdown END) AS NewFeatures,
           MAX(CASE WHEN SectionCode = 'changes' THEN BodyMarkdown END) AS Changes,
           MAX(CASE WHEN SectionCode = 'fixes' THEN BodyMarkdown END) AS Fixes,
           MAX(CASE WHEN SectionCode = 'balance' THEN BodyMarkdown END) AS Balance
    FROM content.UpdateSection
    WHERE MaterialId = material.MaterialId AND Slot = 'P'
) AS sections
WHERE material.Kind = 'update';
GO

CREATE OR ALTER VIEW media.v_PublicImage
AS
SELECT asset.PublicId, asset.StorageKey
FROM media.Asset AS asset
WHERE asset.[State] = 'ready'
  AND (
    EXISTS (SELECT 1 FROM media.PublicSettings AS settings WHERE settings.DefaultNewsCoverId = asset.AssetId)
    OR EXISTS (
        SELECT 1 FROM [account].UserProfile AS profile
        JOIN [account].UserAccount AS account ON account.UserId = profile.UserId
        WHERE profile.AvatarMediaId = asset.AssetId AND account.[Status] <> 'deleted'
    )
    OR EXISTS (
        SELECT 1 FROM content.v_PublicMaterial AS material
        WHERE material.CoverImageId = asset.PublicId
    )
    OR EXISTS (
        SELECT 1 FROM content.InlineMedia AS inlineImage
        JOIN content.v_PublicMaterial AS material ON material.MaterialId = inlineImage.MaterialId
        WHERE inlineImage.Slot = 'P' AND inlineImage.AssetId = asset.AssetId
    )
  );
GO
