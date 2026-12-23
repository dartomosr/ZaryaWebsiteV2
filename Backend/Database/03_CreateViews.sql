-- Модуль 03_CreateViews.sql — представления базы.
USE [ZaryaWebsite];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER VIEW rpt.v_CurrentPublications
AS
SELECT
    material.MaterialId,
    material.Kind,
    material.PublicId,
    published.Title,
    published.Summary,
    material.FirstPublishedAtUtc,
    published.SavedAtUtc AS SnapshotSavedAtUtc,
    material.EditVersion,
    material.CommentsEnabled,
    material.[Status]
FROM content.Material AS material
INNER JOIN content.MaterialContent AS published
    ON published.MaterialId = material.MaterialId AND published.Slot = 'P'
WHERE material.[Status] = 'published'
  AND material.FirstPublishedAtUtc <= SYSUTCDATETIME();
GO

CREATE OR ALTER VIEW rpt.v_ModerationActivity
AS
SELECT
    CONVERT(date, activity.CreatedAtUtc) AS ActivityDateUtc,
    activity.ActorUserId,
    actor.PublicId AS ActorPublicId,
    activity.EventCode,
    COUNT_BIG(*) AS ActionCount
FROM ops.AuditEvent AS activity
LEFT JOIN [account].UserAccount AS actor ON actor.UserId = activity.ActorUserId
WHERE activity.Outcome = 'succeeded'
  AND activity.EventCode IN ('comment_hidden','comment_restored','comment_restricted','comment_restriction_removed')
GROUP BY CONVERT(date, activity.CreatedAtUtc), activity.ActorUserId, actor.PublicId, activity.EventCode;
GO

CREATE OR ALTER VIEW rpt.v_MediaUsage
AS
WITH ReferencesByScope AS (
    SELECT CoverMediaId AS AssetId, CASE Slot WHEN 'D' THEN 'draft' ELSE 'published' END AS [Scope]
    FROM content.MaterialContent
    WHERE CoverMediaId IS NOT NULL
    UNION ALL
    SELECT AssetId, CASE Slot WHEN 'D' THEN 'draft' ELSE 'published' END
    FROM content.InlineMedia
    UNION ALL
    SELECT AssetId, 'revision'
    FROM content.RevisionMedia
    UNION ALL
    SELECT AssetId, CASE Slot WHEN 'D' THEN 'draft' ELSE 'published' END
    FROM site.PressKitMedia
    UNION ALL
    SELECT AssetId, 'archive'
    FROM site.PressKitArchiveEntry
    UNION ALL
    SELECT AvatarMediaId, 'avatar'
    FROM [account].UserProfile
    WHERE AvatarMediaId IS NOT NULL
    UNION ALL
    SELECT DefaultNewsCoverId, 'system'
    FROM media.PublicSettings
), UsageCounts AS (
    SELECT
        AssetId,
        COUNT_BIG(*) AS TotalUses,
        SUM(CONVERT(bigint, CASE WHEN [Scope] = 'draft' THEN 1 ELSE 0 END)) AS DraftUses,
        SUM(CONVERT(bigint, CASE WHEN [Scope] = 'published' THEN 1 ELSE 0 END)) AS PublishedSnapshotUses,
        SUM(CONVERT(bigint, CASE WHEN [Scope] = 'revision' THEN 1 ELSE 0 END)) AS RevisionUses,
        SUM(CONVERT(bigint, CASE WHEN [Scope] = 'archive' THEN 1 ELSE 0 END)) AS ArchiveUses,
        SUM(CONVERT(bigint, CASE WHEN [Scope] = 'avatar' THEN 1 ELSE 0 END)) AS AvatarUses,
        SUM(CONVERT(bigint, CASE WHEN [Scope] = 'system' THEN 1 ELSE 0 END)) AS SystemUses
    FROM ReferencesByScope
    GROUP BY AssetId
)
SELECT
    asset.AssetId,
    asset.PublicId,
    asset.OriginalFileName,
    asset.MimeType,
    asset.SizeBytes,
    asset.[State],
    COALESCE(usage.TotalUses, 0) AS TotalUses,
    COALESCE(usage.DraftUses, 0) AS DraftUses,
    COALESCE(usage.PublishedSnapshotUses, 0) AS PublishedSnapshotUses,
    COALESCE(usage.RevisionUses, 0) AS RevisionUses,
    COALESCE(usage.ArchiveUses, 0) AS ArchiveUses,
    COALESCE(usage.AvatarUses, 0) AS AvatarUses,
    COALESCE(usage.SystemUses, 0) AS SystemUses
FROM media.Asset AS asset
LEFT JOIN UsageCounts AS usage ON usage.AssetId = asset.AssetId;
GO
