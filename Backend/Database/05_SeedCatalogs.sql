-- Модуль 05_SeedCatalogs.sql — начальные значения справочников.
USE [ZaryaWebsite];
GO

SET XACT_ABORT ON;

-- Supply an approved catalogue as a JSON array with id, label, iconKey and sortOrder.
-- The current contract delegates the actual values to the project content team.
DECLARE @ReactionCatalog nvarchar(max) = N'[
  {"id":"like","label":"Нравится","iconKey":"like","sortOrder":1},
  {"id":"dislike","label":"Не нравится","iconKey":"dislike","sortOrder":2}
]';

IF ISJSON(@ReactionCatalog, ARRAY) <> 1
    THROW 51040, 'The reaction catalogue must be a JSON array.', 1;

DECLARE @Input TABLE (
    Id nvarchar(max) COLLATE Latin1_General_100_BIN2 NULL,
    Label nvarchar(max) NULL,
    IconKey nvarchar(max) NULL,
    SortOrder int NULL
);
INSERT @Input (Id, Label, IconKey, SortOrder)
SELECT Id, Label, IconKey, SortOrder
FROM OPENJSON(@ReactionCatalog)
WITH (
    Id nvarchar(max) '$.id',
    Label nvarchar(max) '$.label',
    IconKey nvarchar(max) '$.iconKey',
    SortOrder int '$.sortOrder'
);

IF EXISTS (
    SELECT 1 FROM @Input
    WHERE Id IS NULL OR LEN(TRIM(Id)) = 0 OR DATALENGTH(Id) > 256 OR DATALENGTH(Id) <> DATALENGTH(TRIM(Id))
       OR Label IS NULL OR LEN(TRIM(Label)) = 0 OR DATALENGTH(Label) > 200
       OR IconKey IS NULL OR LEN(TRIM(IconKey)) = 0 OR DATALENGTH(IconKey) > 200
       OR SortOrder IS NULL OR SortOrder NOT BETWEEN 1 AND 255
)
    THROW 51041, 'A reaction entry has an invalid id, label, iconKey or sortOrder.', 1;

IF EXISTS (SELECT Id FROM @Input GROUP BY Id HAVING COUNT(*) > 1)
   OR EXISTS (SELECT SortOrder FROM @Input GROUP BY SortOrder HAVING COUNT(*) > 1)
    THROW 51042, 'The reaction catalogue contains duplicate ids or sort positions.', 1;

BEGIN TRANSACTION;

INSERT [account].[Role] (RoleCode, [Name])
SELECT seed.Code, seed.[Name]
FROM (VALUES ('user', N'Пользователь'), ('moderator', N'Модератор'),
    ('admin', N'Администратор'), ('owner', N'Владелец')) AS seed(Code, [Name])
WHERE NOT EXISTS (SELECT 1 FROM [account].[Role] WITH (UPDLOCK, HOLDLOCK) WHERE RoleCode = seed.Code);

INSERT content.UpdateSectionType (Code, SortOrder)
SELECT seed.Code, seed.SortOrder
FROM (VALUES ('newFeatures', 1), ('changes', 2), ('fixes', 3), ('balance', 4)) AS seed(Code, SortOrder)
WHERE NOT EXISTS (SELECT 1 FROM content.UpdateSectionType WITH (UPDLOCK, HOLDLOCK) WHERE Code = seed.Code);

IF EXISTS (
    SELECT 1
    FROM @Input AS seed
    INNER JOIN social.ReactionType AS existing WITH (UPDLOCK, HOLDLOCK)
        ON existing.Code = seed.Id OR existing.SortOrder = seed.SortOrder
    WHERE existing.Code <> seed.Id OR existing.Label COLLATE Latin1_General_100_BIN2 <> seed.Label COLLATE Latin1_General_100_BIN2
       OR existing.IconKey COLLATE Latin1_General_100_BIN2 <> seed.IconKey COLLATE Latin1_General_100_BIN2
       OR existing.SortOrder <> seed.SortOrder
)
    THROW 51043, 'The new reaction catalogue conflicts with an existing entry.', 1;

INSERT social.ReactionType (Code, Label, IconKey, SortOrder)
SELECT seed.Id, seed.Label, seed.IconKey, seed.SortOrder
FROM @Input AS seed
WHERE NOT EXISTS (SELECT 1 FROM social.ReactionType WITH (UPDLOCK, HOLDLOCK) WHERE Code = seed.Id);

INSERT site.Resource (Kind, ResourceKey)
SELECT seed.Kind, N'main'
FROM (VALUES ('faqOrder'), ('presskit'), ('gameSummary')) AS seed(Kind)
WHERE NOT EXISTS (
    SELECT 1 FROM site.Resource WITH (UPDLOCK, HOLDLOCK) WHERE Kind = seed.Kind AND ResourceKey = N'main'
);

-- World Machine text keys are fixed registry entries. They are seeded from the
-- existing game's title/description; editors may change text, never graph keys.
IF NOT EXISTS (SELECT 1 FROM site.Resource WITH (UPDLOCK, HOLDLOCK) WHERE Kind = 'worldMachineText' AND ResourceKey = N'gameOverview')
    INSERT site.Resource (Kind, ResourceKey) VALUES ('worldMachineText', N'gameOverview');

DECLARE @WorldMachineResourceId bigint = (
    SELECT ResourceId FROM site.Resource WHERE Kind = 'worldMachineText' AND ResourceKey = N'gameOverview'
);
IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = @WorldMachineResourceId AND Slot = 'P')
    INSERT site.Snapshot (ResourceId, Slot) VALUES (@WorldMachineResourceId, 'P');
IF NOT EXISTS (SELECT 1 FROM site.WorldMachineText WHERE ResourceId = @WorldMachineResourceId AND Slot = 'P')
    INSERT site.WorldMachineText (ResourceId, Slot, Title, BodyMarkdown)
    VALUES (@WorldMachineResourceId, 'P', N'ЗАРЯ: Марш Революции', N'Пошаговая сюжетная стратегия в альтернативном мире. Возьмите на себя роль лидера отряда и проведите его через сложные события революции.');

IF NOT EXISTS (SELECT 1 FROM site.WorldMachineGeneration WITH (UPDLOCK, HOLDLOCK) WHERE GenerationId = 1)
    INSERT site.WorldMachineGeneration (GenerationCode) VALUES (CONVERT(nvarchar(36), NEWID()));

COMMIT TRANSACTION;
GO
