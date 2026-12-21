using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using ZaryaWebSite.StorageProvider;

namespace ZaryaWebSite.WebApi;

/// <summary>SQL-backed operations that need a local account id as well as the Keycloak subject.</summary>
public sealed class SqlWebsiteFeatures(PublicationDbContext database)
{
    public async Task<long> EnsureAccountAsync(string issuer, string subject, string role, string displayName,
        CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DECLARE @ProviderId bigint;
            SELECT @ProviderId = ProviderId FROM [account].IdentityProvider WITH (UPDLOCK, HOLDLOCK) WHERE Issuer = {issuer};
            IF @ProviderId IS NULL
            BEGIN
                INSERT [account].IdentityProvider (Issuer) VALUES ({issuer});
                SET @ProviderId = SCOPE_IDENTITY();
            END;
            IF NOT EXISTS (SELECT 1 FROM [account].UserAccount WITH (UPDLOCK, HOLDLOCK)
                WHERE ProviderId = @ProviderId AND Subject = {subject})
            BEGIN
                INSERT [account].UserAccount (PublicId, ProviderId, Subject, RoleCode)
                VALUES ({subject}, @ProviderId, {subject}, {role});
                DECLARE @NewUserId bigint = SCOPE_IDENTITY();
                INSERT [account].UserProfile (UserId, DisplayName) VALUES (@NewUserId, {displayName});
            END
            ELSE
            BEGIN
                UPDATE accountRow SET RoleCode = {role}
                FROM [account].UserAccount AS accountRow
                WHERE accountRow.ProviderId = @ProviderId AND accountRow.Subject = {subject}
                    AND accountRow.[Status] = 'active';
                UPDATE profile SET DisplayName = COALESCE(profile.DisplayName, {displayName})
                FROM [account].UserProfile AS profile
                INNER JOIN [account].UserAccount AS accountRow ON accountRow.UserId = profile.UserId
                WHERE accountRow.ProviderId = @ProviderId AND accountRow.Subject = {subject};
            END;
            """, cancellationToken);
        var activeUserId = await database.Database.SqlQuery<long>($"""
            SELECT UserId AS Value FROM [account].UserAccount
            WHERE ProviderId = (SELECT ProviderId FROM [account].IdentityProvider WHERE Issuer = {issuer})
              AND Subject = {subject} AND [Status] = 'active'
            """).SingleOrDefaultAsync(cancellationToken);
        if (activeUserId == 0) throw new FeatureStoreException(403, "account_inactive");
        await transaction.CommitAsync(cancellationToken);
        return activeUserId;
    }

    public Task SetDisplayNameAsync(long userId, string displayName, CancellationToken cancellationToken) =>
        database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE [account].UserProfile SET DisplayName = {displayName}, UpdatedAtUtc = SYSUTCDATETIME()
            WHERE UserId = {userId};
            IF @@ROWCOUNT = 0 INSERT [account].UserProfile (UserId, DisplayName) VALUES ({userId}, {displayName});
            """, cancellationToken);

    public Task<string?> GetDisplayNameAsync(long userId, CancellationToken cancellationToken) =>
        database.Database.SqlQuery<string?>($"SELECT DisplayName AS Value FROM [account].UserProfile WHERE UserId = {userId}")
            .SingleOrDefaultAsync(cancellationToken);

    public async Task<FeatureMediaRecord?> GetMediaAsync(string publicId, CancellationToken cancellationToken)
    {
        var row = await database.Database.SqlQuery<MediaRow>($"""
            SELECT asset.PublicId AS Id, asset.OriginalFileName AS FileName, asset.MimeType, asset.SizeBytes,
                   asset.CreatedAtUtc AS CreatedAt, asset.StorageKey,
                   (SELECT COUNT_BIG(*) FROM content.MaterialContent WHERE CoverMediaId = asset.AssetId)
                 + (SELECT COUNT_BIG(*) FROM content.InlineMedia WHERE AssetId = asset.AssetId)
                 + (SELECT COUNT_BIG(*) FROM content.RevisionMedia WHERE AssetId = asset.AssetId)
                 + (SELECT COUNT_BIG(*) FROM site.PressKitMedia WHERE AssetId = asset.AssetId)
                 + (SELECT COUNT_BIG(*) FROM site.PressKitArchiveEntry WHERE AssetId = asset.AssetId)
                 + (SELECT COUNT_BIG(*) FROM [account].UserProfile WHERE AvatarMediaId = asset.AssetId)
                 + (SELECT COUNT_BIG(*) FROM media.PublicSettings WHERE DefaultNewsCoverId = asset.AssetId) AS UsageCount
            FROM media.Asset AS asset WHERE asset.PublicId = {publicId} AND asset.[State] = 'ready'
            """).SingleOrDefaultAsync(cancellationToken);
        return row is null ? null : new FeatureMediaRecord(row.Id, row.FileName, row.MimeType, row.SizeBytes,
            row.CreatedAt, row.UsageCount, row.StorageKey);
    }

    public async Task<FeatureMediaRecord[]> ListMediaAsync(int page, int pageSize, CancellationToken cancellationToken)
    {
        var ids = await database.Database.SqlQuery<string>($"""
            SELECT PublicId AS Value FROM media.Asset WHERE [State] = 'ready'
            ORDER BY CreatedAtUtc DESC, AssetId DESC
            OFFSET {(page - 1L) * pageSize} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
            """).ToArrayAsync(cancellationToken);
        var rows = new List<FeatureMediaRecord>(ids.Length);
        foreach (var id in ids)
        {
            var item = await GetMediaAsync(id, cancellationToken);
            if (item is not null) rows.Add(item);
        }
        return rows.ToArray();
    }

    public async Task<string?> DeleteMediaAsync(string publicId, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, cancellationToken);
        var row = await database.Database.SqlQuery<MediaDeleteRow>($"""
            SELECT AssetId, StorageKey FROM media.Asset WITH (UPDLOCK, HOLDLOCK)
            WHERE PublicId = {publicId} AND [State] = 'ready'
            """).SingleOrDefaultAsync(cancellationToken);
        if (row is null) return null;
        var references = await database.Database.SqlQuery<long>($"""
            SELECT (SELECT COUNT_BIG(*) FROM content.MaterialContent WHERE CoverMediaId = {row.AssetId})
                 + (SELECT COUNT_BIG(*) FROM content.InlineMedia WHERE AssetId = {row.AssetId})
                 + (SELECT COUNT_BIG(*) FROM content.RevisionMedia WHERE AssetId = {row.AssetId})
                 + (SELECT COUNT_BIG(*) FROM site.PressKitMedia WHERE AssetId = {row.AssetId})
                 + (SELECT COUNT_BIG(*) FROM site.PressKitArchiveEntry WHERE AssetId = {row.AssetId})
                 + (SELECT COUNT_BIG(*) FROM [account].UserProfile WHERE AvatarMediaId = {row.AssetId})
                 + (SELECT COUNT_BIG(*) FROM media.PublicSettings WHERE DefaultNewsCoverId = {row.AssetId}) AS Value
            """).SingleAsync(cancellationToken);
        if (references > 0) throw new FeatureStoreException(409, "media_in_use");
        await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE media.Asset SET [State] = 'deleted' WHERE AssetId = {row.AssetId}", cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return row.StorageKey;
    }

    public async Task<FeatureMediaReference[]> GetMediaReferencesAsync(string publicId, CancellationToken cancellationToken)
    {
        var assetId = await database.Database.SqlQuery<long>($"SELECT AssetId AS Value FROM media.Asset WHERE PublicId = {publicId} AND [State] = 'ready'")
            .SingleOrDefaultAsync(cancellationToken);
        if (assetId == 0) return [];
        var rows = await database.Database.SqlQuery<MediaReferenceRow>($"""
            SELECT 'news' AS Kind, material.PublicId AS ResourceId,
                   CASE source.Slot WHEN 'P' THEN 'published' ELSE 'draft' END AS Scope,
                   COALESCE(source.Title, N'') AS Title
            FROM content.MaterialContent AS source INNER JOIN content.Material AS material ON material.MaterialId = source.MaterialId
            WHERE source.CoverMediaId = {assetId}
            UNION ALL
            SELECT 'update', material.PublicId, CASE source.Slot WHEN 'P' THEN 'published' ELSE 'draft' END, COALESCE(source.Title, N'')
            FROM content.InlineMedia AS inlineAsset INNER JOIN content.Material AS material ON material.MaterialId = inlineAsset.MaterialId
            INNER JOIN content.MaterialContent AS source ON source.MaterialId = inlineAsset.MaterialId AND source.Slot = inlineAsset.Slot
            WHERE inlineAsset.AssetId = {assetId}
            UNION ALL
            SELECT material.Kind, material.PublicId, 'revision', COALESCE(source.Title, N'')
            FROM content.RevisionMedia AS revisionAsset INNER JOIN content.Material AS material ON material.MaterialId = revisionAsset.MaterialId
            INNER JOIN content.Revision AS revision ON revision.MaterialId = revisionAsset.MaterialId AND revision.RevisionNo = revisionAsset.RevisionNo
            LEFT JOIN content.MaterialContent AS source ON source.MaterialId = material.MaterialId AND source.Slot = 'P'
            WHERE revisionAsset.AssetId = {assetId}
            """).ToArrayAsync(cancellationToken);
        return rows.Select(item => new FeatureMediaReference(item.Kind, item.ResourceId, item.Scope, item.Title)).ToArray();
    }

    public async Task<FeatureMedia> UploadMediaAsync(string storagePath, string originalName, string mimeType,
        byte[] bytes, long userId, CancellationToken cancellationToken)
    {
        var id = Guid.NewGuid().ToString("N");
        var extension = mimeType switch { "image/jpeg" => ".jpg", "image/png" => ".png", "image/webp" => ".webp", _ => throw new FeatureStoreException(422, "unsupported_image_type") };
        var key = id + extension;
        Directory.CreateDirectory(storagePath);
        var fullPath = Path.GetFullPath(Path.Combine(storagePath, key));
        var expectedRoot = Path.GetFullPath(storagePath) + Path.DirectorySeparatorChar;
        if (!fullPath.StartsWith(expectedRoot, StringComparison.OrdinalIgnoreCase)) throw new FeatureStoreException(422, "invalid_file_name");
        await File.WriteAllBytesAsync(fullPath, bytes, cancellationToken);
        var safeName = Path.GetFileName(originalName);
        if (string.IsNullOrWhiteSpace(safeName)) safeName = "upload" + extension;
        if (safeName.Length > 260) safeName = safeName[^260..];
        try
        {
            var hash = SHA256.HashData(bytes);
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT media.Asset (PublicId, OriginalFileName, StorageKey, MimeType, SizeBytes, Sha256, CreatedByUserId, [State])
                VALUES ({id}, {safeName}, {key}, {mimeType}, {bytes.Length}, {hash}, {userId}, 'ready');
                """, cancellationToken);
        }
        catch
        {
            File.Delete(fullPath);
            throw;
        }
        return new FeatureMedia(id, safeName, mimeType, bytes.Length, $"/api/images/{id}");
    }

    public async Task<(string Id, long EditVersion)> SaveNewsDraftAsync(long actorId, string? publicId,
        long? expectedVersion, string title, string summary, string bodyMarkdown, string? coverMediaId,
        string? coverAlt, string? coverCaption, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var id = publicId ?? Guid.NewGuid().ToString("N");
        var materialId = await database.Database.SqlQuery<long>($"""
            SELECT MaterialId AS Value FROM content.Material WITH (UPDLOCK, HOLDLOCK)
            WHERE Kind = 'news' AND PublicId = {id}
            """).SingleOrDefaultAsync(cancellationToken);
        var assetId = coverMediaId is null ? (long?)null : await database.Database.SqlQuery<long>($"""
            SELECT AssetId AS Value FROM media.Asset WHERE PublicId = {coverMediaId} AND [State] = 'ready'
            """).SingleOrDefaultAsync(cancellationToken);
        if (coverMediaId is not null && assetId is null) throw new FeatureStoreException(422, "cover_media_not_found");
        long version;
        if (materialId == 0)
        {
            if (publicId is not null) throw new FeatureStoreException(404, "news_not_found");
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT content.Material (Kind, PublicId, AuthorId, [Status], CommentsEnabled)
                VALUES ('news', {id}, {actorId}, 'draft', 1);
                """, cancellationToken);
            materialId = await database.Database.SqlQuery<long>($"SELECT MaterialId AS Value FROM content.Material WHERE Kind = 'news' AND PublicId = {id}")
                .SingleAsync(cancellationToken);
            await database.Database.ExecuteSqlInterpolatedAsync($"INSERT content.News (MaterialId) VALUES ({materialId})", cancellationToken);
            version = 1;
        }
        else
        {
            var state = await database.Database.SqlQuery<MaterialStateRow>($"""
                SELECT [Status] AS Status, EditVersion FROM content.Material WHERE MaterialId = {materialId}
                """).SingleAsync(cancellationToken);
            if (state.Status == "trashed") throw new FeatureStoreException(409, "news_trashed");
            if (expectedVersion is null || state.EditVersion != expectedVersion) throw new FeatureStoreException(412, "edit_version_stale");
            version = state.EditVersion + 1;
            await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE content.Material SET EditVersion = {version} WHERE MaterialId = {materialId}", cancellationToken);
        }
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.MaterialContent SET Title = {title}, Summary = {summary}, CoverMediaId = {assetId}, SavedAtUtc = SYSUTCDATETIME()
              WHERE MaterialId = {materialId} AND Slot = 'D';
            IF @@ROWCOUNT = 0 INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId)
              VALUES ({materialId}, 'D', {title}, {summary}, {assetId});
            UPDATE content.NewsContent SET BodyMarkdown = {bodyMarkdown}, CoverAlt = {coverAlt}, CoverCaption = {coverCaption}
              WHERE MaterialId = {materialId} AND Slot = 'D';
            IF @@ROWCOUNT = 0 INSERT content.NewsContent (MaterialId, Slot, BodyMarkdown, CoverAlt, CoverCaption)
              VALUES ({materialId}, 'D', {bodyMarkdown}, {coverAlt}, {coverCaption});
            """, cancellationToken);
        var revisionNo = await database.Database.SqlQuery<int>($"SELECT ISNULL(MAX(RevisionNo), 0) + 1 AS Value FROM content.Revision WHERE MaterialId = {materialId}")
            .SingleAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT content.Revision (MaterialId, RevisionNo, PublicId, CreatedByUserId)
            VALUES ({materialId}, {revisionNo}, CONVERT(nvarchar(36), NEWID()), {actorId});
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return (id, version);
    }

    public async Task<FeatureCmsNews?> GetCmsNewsAsync(string publicId, CancellationToken cancellationToken)
    {
        var row = await database.Database.SqlQuery<CmsNewsRow>($"""
            SELECT material.PublicId AS Id, material.[Status] AS Status, material.EditVersion, material.CommentsEnabled,
                   schedule.RunAtUtc AS ScheduledAt,
                   draft.Title AS DraftTitle, draft.Summary AS DraftSummary, draftCover.PublicId AS DraftCoverId,
                   draftBody.BodyMarkdown AS DraftBody, draftBody.CoverAlt AS DraftCoverAlt, draftBody.CoverCaption AS DraftCoverCaption,
                   published.Title AS PublishedTitle, published.Summary AS PublishedSummary, publishedCover.PublicId AS PublishedCoverId,
                   publishedBody.BodyMarkdown AS PublishedBody, publishedBody.CoverAlt AS PublishedCoverAlt,
                   publishedBody.CoverCaption AS PublishedCoverCaption, material.FirstPublishedAtUtc AS PublishedAt
            FROM content.Material AS material
            LEFT JOIN content.MaterialContent AS draft ON draft.MaterialId = material.MaterialId AND draft.Slot = 'D'
            LEFT JOIN content.NewsContent AS draftBody ON draftBody.MaterialId = material.MaterialId AND draftBody.Slot = 'D'
            LEFT JOIN media.Asset AS draftCover ON draftCover.AssetId = draft.CoverMediaId
            LEFT JOIN content.MaterialContent AS published ON published.MaterialId = material.MaterialId AND published.Slot = 'P'
            LEFT JOIN content.NewsContent AS publishedBody ON publishedBody.MaterialId = material.MaterialId AND publishedBody.Slot = 'P'
            LEFT JOIN media.Asset AS publishedCover ON publishedCover.AssetId = published.CoverMediaId
            LEFT JOIN content.PublicationSchedule AS schedule ON schedule.MaterialId = material.MaterialId
            WHERE material.Kind = 'news' AND material.PublicId = {publicId}
            """).SingleOrDefaultAsync(cancellationToken);
        return row is null ? null : ToFeatureCmsNews(row);
    }

    public async Task<FeatureCmsNews[]> ListCmsNewsAsync(string status, int page, int pageSize,
        CancellationToken cancellationToken)
    {
        var ids = await database.Database.SqlQuery<string>($"""
            SELECT PublicId AS Value FROM content.Material
            WHERE Kind = 'news' AND ({status} = 'all' OR [Status] = {status})
            ORDER BY CreatedAtUtc DESC, MaterialId DESC
            OFFSET {(page - 1L) * pageSize} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
            """).ToArrayAsync(cancellationToken);
        var rows = new List<FeatureCmsNews>(ids.Length);
        foreach (var id in ids)
        {
            var item = await GetCmsNewsAsync(id, cancellationToken);
            if (item is not null) rows.Add(item);
        }
        return rows.ToArray();
    }

    public async Task<long> PublishNewsAsync(string publicId, long actorId, long expectedVersion,
        CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var materialId = await database.Database.SqlQuery<long>($"""
            SELECT MaterialId AS Value FROM content.Material WITH (UPDLOCK, HOLDLOCK)
            WHERE Kind = 'news' AND PublicId = {publicId}
            """).SingleOrDefaultAsync(cancellationToken);
        if (materialId == 0) throw new FeatureStoreException(404, "news_not_found");
        var state = await database.Database.SqlQuery<MaterialStateRow>($"SELECT [Status] AS Status, EditVersion FROM content.Material WHERE MaterialId = {materialId}")
            .SingleAsync(cancellationToken);
        if (state.EditVersion != expectedVersion) throw new FeatureStoreException(412, "edit_version_stale");
        var complete = await database.Database.SqlQuery<bool>($"""
            SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D'
                AND NULLIF(TRIM(Title), '') IS NOT NULL AND NULLIF(TRIM(Summary), '') IS NOT NULL)
              AND EXISTS (SELECT 1 FROM content.NewsContent WHERE MaterialId = {materialId} AND Slot = 'D'
                AND NULLIF(TRIM(BodyMarkdown), '') IS NOT NULL) THEN 1 ELSE 0 END AS bit) AS Value
            """).SingleAsync(cancellationToken);
        if (!complete) throw new FeatureStoreException(422, "draft_incomplete");
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.MaterialContent SET Title = source.Title, Summary = source.Summary, CoverMediaId = source.CoverMediaId,
                SavedAtUtc = SYSUTCDATETIME()
            FROM content.MaterialContent AS target
            INNER JOIN content.MaterialContent AS source ON source.MaterialId = target.MaterialId AND source.Slot = 'D'
            WHERE target.MaterialId = {materialId} AND target.Slot = 'P';
            IF @@ROWCOUNT = 0 INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId)
                SELECT MaterialId, 'P', Title, Summary, CoverMediaId FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D';
            UPDATE content.NewsContent SET BodyMarkdown = source.BodyMarkdown, CoverAlt = source.CoverAlt, CoverCaption = source.CoverCaption
            FROM content.NewsContent AS target
            INNER JOIN content.NewsContent AS source ON source.MaterialId = target.MaterialId AND source.Slot = 'D'
            WHERE target.MaterialId = {materialId} AND target.Slot = 'P';
            IF @@ROWCOUNT = 0 INSERT content.NewsContent (MaterialId, Slot, BodyMarkdown, CoverAlt, CoverCaption)
                SELECT MaterialId, 'P', BodyMarkdown, CoverAlt, CoverCaption FROM content.NewsContent WHERE MaterialId = {materialId} AND Slot = 'D';
            """, cancellationToken);
        var version = state.EditVersion + 1;
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.Material SET [Status] = 'published', FirstPublishedAtUtc = COALESCE(FirstPublishedAtUtc, SYSUTCDATETIME()),
                EditVersion = {version} WHERE MaterialId = {materialId};
            """, cancellationToken);
        var revisionNo = await database.Database.SqlQuery<int>($"SELECT ISNULL(MAX(RevisionNo), 0) + 1 AS Value FROM content.Revision WHERE MaterialId = {materialId}")
            .SingleAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT content.Revision (MaterialId, RevisionNo, PublicId, CreatedByUserId)
                VALUES ({materialId}, {revisionNo}, CONVERT(nvarchar(36), NEWID()), {actorId});
            INSERT ops.AuditEvent (ActorUserId, EventCode, EntityKind, EntityPublicId, Outcome)
                VALUES ({actorId}, 'news_published', 'news', {publicId}, 'succeeded');
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return version;
    }

    public async Task<(string Id, long EditVersion)> SaveUpdateDraftAsync(long actorId, string? publicId,
        long? expectedVersion, string title, string summary, string? coverMediaId, string? versionLabel,
        DateOnly? releaseDate, IReadOnlyDictionary<string, string> sections, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var id = publicId ?? Guid.NewGuid().ToString("N");
        var materialId = await database.Database.SqlQuery<long>($"""
            SELECT MaterialId AS Value FROM content.Material WITH (UPDLOCK, HOLDLOCK)
            WHERE Kind = 'update' AND PublicId = {id}
            """).SingleOrDefaultAsync(cancellationToken);
        var assetId = coverMediaId is null ? (long?)null : await database.Database.SqlQuery<long>($"""
            SELECT AssetId AS Value FROM media.Asset WHERE PublicId = {coverMediaId} AND [State] = 'ready'
            """).SingleOrDefaultAsync(cancellationToken);
        if (coverMediaId is not null && assetId is null) throw new FeatureStoreException(422, "cover_media_not_found");
        long version;
        if (materialId == 0)
        {
            if (publicId is not null) throw new FeatureStoreException(404, "update_not_found");
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT content.Material (Kind, PublicId, AuthorId, [Status], CommentsEnabled)
                VALUES ('update', {id}, {actorId}, 'draft', 1);
                """, cancellationToken);
            materialId = await database.Database.SqlQuery<long>($"SELECT MaterialId AS Value FROM content.Material WHERE Kind = 'update' AND PublicId = {id}")
                .SingleAsync(cancellationToken);
            version = 1;
        }
        else
        {
            var state = await database.Database.SqlQuery<MaterialStateRow>($"SELECT [Status] AS Status, EditVersion FROM content.Material WHERE MaterialId = {materialId}")
                .SingleAsync(cancellationToken);
            if (state.Status == "trashed") throw new FeatureStoreException(409, "update_trashed");
            if (expectedVersion is null || state.EditVersion != expectedVersion) throw new FeatureStoreException(412, "edit_version_stale");
            version = state.EditVersion + 1;
            await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE content.Material SET EditVersion = {version} WHERE MaterialId = {materialId}", cancellationToken);
        }
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.MaterialContent SET Title = {title}, Summary = {summary}, CoverMediaId = {assetId}, SavedAtUtc = SYSUTCDATETIME()
              WHERE MaterialId = {materialId} AND Slot = 'D';
            IF @@ROWCOUNT = 0 INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId)
              VALUES ({materialId}, 'D', {title}, {summary}, {assetId});
            UPDATE content.UpdateContent SET VersionLabel = {versionLabel}, ReleaseDate = {releaseDate}
              WHERE MaterialId = {materialId} AND Slot = 'D';
            IF @@ROWCOUNT = 0 INSERT content.UpdateContent (MaterialId, Slot, VersionLabel, ReleaseDate)
              VALUES ({materialId}, 'D', {versionLabel}, {releaseDate});
            DELETE content.UpdateSection WHERE MaterialId = {materialId} AND Slot = 'D';
            """, cancellationToken);
        foreach (var section in sections)
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT content.UpdateSection (MaterialId, Slot, SectionCode, BodyMarkdown)
                VALUES ({materialId}, 'D', {section.Key}, {section.Value});
                """, cancellationToken);
        }
        var revisionNo = await database.Database.SqlQuery<int>($"SELECT ISNULL(MAX(RevisionNo), 0) + 1 AS Value FROM content.Revision WHERE MaterialId = {materialId}")
            .SingleAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT content.Revision (MaterialId, RevisionNo, PublicId, CreatedByUserId)
            VALUES ({materialId}, {revisionNo}, CONVERT(nvarchar(36), NEWID()), {actorId});
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return (id, version);
    }

    public async Task<object?> GetCmsUpdateAsync(string publicId, CancellationToken cancellationToken)
    {
        var row = await database.Database.SqlQuery<CmsUpdateRow>($"""
            SELECT material.MaterialId AS MaterialId, material.PublicId AS Id, material.[Status] AS Status,
                   material.EditVersion, material.CommentsEnabled, draft.Title AS DraftTitle, draft.Summary AS DraftSummary,
                   draftCover.PublicId AS DraftCoverId, draftUpdate.VersionLabel AS DraftVersion,
                   draftUpdate.ReleaseDate AS DraftReleaseDate, published.Title AS PublishedTitle,
                   published.Summary AS PublishedSummary, publishedCover.PublicId AS PublishedCoverId,
                   publishedUpdate.VersionLabel AS PublishedVersion, publishedUpdate.ReleaseDate AS PublishedReleaseDate,
                   material.FirstPublishedAtUtc AS PublishedAt
            FROM content.Material AS material
            LEFT JOIN content.MaterialContent AS draft ON draft.MaterialId = material.MaterialId AND draft.Slot = 'D'
            LEFT JOIN content.UpdateContent AS draftUpdate ON draftUpdate.MaterialId = material.MaterialId AND draftUpdate.Slot = 'D'
            LEFT JOIN media.Asset AS draftCover ON draftCover.AssetId = draft.CoverMediaId
            LEFT JOIN content.MaterialContent AS published ON published.MaterialId = material.MaterialId AND published.Slot = 'P'
            LEFT JOIN content.UpdateContent AS publishedUpdate ON publishedUpdate.MaterialId = material.MaterialId AND publishedUpdate.Slot = 'P'
            LEFT JOIN media.Asset AS publishedCover ON publishedCover.AssetId = published.CoverMediaId
            WHERE material.Kind = 'update' AND material.PublicId = {publicId}
            """).SingleOrDefaultAsync(cancellationToken);
        if (row is null) return null;
        var sectionRows = await database.Database.SqlQuery<CmsSectionRow>($"""
            SELECT Slot, SectionCode AS Code, BodyMarkdown FROM content.UpdateSection WHERE MaterialId = {row.MaterialId}
            """).ToArrayAsync(cancellationToken);
        var draftSections = sectionRows.Where(item => item.Slot == "D").ToDictionary(item => item.Code, item => item.BodyMarkdown);
        var publishedSections = sectionRows.Where(item => item.Slot == "P").ToDictionary(item => item.Code, item => item.BodyMarkdown);
        object? draft = row.DraftTitle is null && row.DraftSummary is null && row.DraftVersion is null ? null : new
        {
            title = row.DraftTitle, summary = row.DraftSummary, version = row.DraftVersion,
            releaseDate = row.DraftReleaseDate, coverMediaId = row.DraftCoverId, sections = draftSections
        };
        object? published = row.PublishedTitle is null ? null : new
        {
            title = row.PublishedTitle, summary = row.PublishedSummary, version = row.PublishedVersion,
            releaseDate = row.PublishedReleaseDate, coverMediaId = row.PublishedCoverId, sections = publishedSections,
            publishedAt = row.PublishedAt is null ? (DateTimeOffset?)null : new DateTimeOffset(DateTime.SpecifyKind(row.PublishedAt.Value, DateTimeKind.Utc))
        };
        return new { row.Id, row.Status, draft, published, scheduledAt = (DateTimeOffset?)null,
            row.EditVersion, row.CommentsEnabled };
    }

    public async Task<object[]> ListCmsUpdatesAsync(string status, int page, int pageSize, CancellationToken cancellationToken)
    {
        var ids = await database.Database.SqlQuery<string>($"""
            SELECT PublicId AS Value FROM content.Material WHERE Kind = 'update'
              AND ({status} = 'all' OR [Status] = {status})
            ORDER BY CreatedAtUtc DESC, MaterialId DESC
            OFFSET {(page - 1L) * pageSize} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
            """).ToArrayAsync(cancellationToken);
        var result = new List<object>(ids.Length);
        foreach (var id in ids)
        {
            var item = await GetCmsUpdateAsync(id, cancellationToken);
            if (item is not null) result.Add(item);
        }
        return result.ToArray();
    }

    public async Task<long> PublishUpdateAsync(string publicId, long actorId, long expectedVersion,
        CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var materialId = await database.Database.SqlQuery<long>($"""
            SELECT MaterialId AS Value FROM content.Material WITH (UPDLOCK, HOLDLOCK)
            WHERE Kind = 'update' AND PublicId = {publicId}
            """).SingleOrDefaultAsync(cancellationToken);
        if (materialId == 0) throw new FeatureStoreException(404, "update_not_found");
        var state = await database.Database.SqlQuery<MaterialStateRow>($"SELECT [Status] AS Status, EditVersion FROM content.Material WHERE MaterialId = {materialId}")
            .SingleAsync(cancellationToken);
        if (state.EditVersion != expectedVersion) throw new FeatureStoreException(412, "edit_version_stale");
        var complete = await database.Database.SqlQuery<bool>($"""
            SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D'
                AND NULLIF(TRIM(Title), '') IS NOT NULL AND NULLIF(TRIM(Summary), '') IS NOT NULL)
              AND EXISTS (SELECT 1 FROM content.UpdateContent WHERE MaterialId = {materialId} AND Slot = 'D'
                AND NULLIF(TRIM(VersionLabel), '') IS NOT NULL)
              AND EXISTS (SELECT 1 FROM content.UpdateSection WHERE MaterialId = {materialId} AND Slot = 'D')
              THEN 1 ELSE 0 END AS bit) AS Value
            """).SingleAsync(cancellationToken);
        if (!complete) throw new FeatureStoreException(422, "draft_incomplete");
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.MaterialContent SET Title = source.Title, Summary = source.Summary, CoverMediaId = source.CoverMediaId,
                SavedAtUtc = SYSUTCDATETIME()
            FROM content.MaterialContent AS target
            INNER JOIN content.MaterialContent AS source ON source.MaterialId = target.MaterialId AND source.Slot = 'D'
            WHERE target.MaterialId = {materialId} AND target.Slot = 'P';
            IF @@ROWCOUNT = 0 INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId)
                SELECT MaterialId, 'P', Title, Summary, CoverMediaId FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D';
            UPDATE content.UpdateContent SET VersionLabel = source.VersionLabel, ReleaseDate = source.ReleaseDate
            FROM content.UpdateContent AS target
            INNER JOIN content.UpdateContent AS source ON source.MaterialId = target.MaterialId AND source.Slot = 'D'
            WHERE target.MaterialId = {materialId} AND target.Slot = 'P';
            IF @@ROWCOUNT = 0 INSERT content.UpdateContent (MaterialId, Slot, VersionLabel, ReleaseDate)
                SELECT MaterialId, 'P', VersionLabel, ReleaseDate FROM content.UpdateContent WHERE MaterialId = {materialId} AND Slot = 'D';
            DELETE content.UpdateSection WHERE MaterialId = {materialId} AND Slot = 'P';
            INSERT content.UpdateSection (MaterialId, Slot, SectionCode, BodyMarkdown)
                SELECT MaterialId, 'P', SectionCode, BodyMarkdown FROM content.UpdateSection WHERE MaterialId = {materialId} AND Slot = 'D';
            """, cancellationToken);
        var version = state.EditVersion + 1;
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.Material SET [Status] = 'published', FirstPublishedAtUtc = COALESCE(FirstPublishedAtUtc, SYSUTCDATETIME()),
                EditVersion = {version} WHERE MaterialId = {materialId};
            """, cancellationToken);
        var revisionNo = await database.Database.SqlQuery<int>($"SELECT ISNULL(MAX(RevisionNo), 0) + 1 AS Value FROM content.Revision WHERE MaterialId = {materialId}")
            .SingleAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT content.Revision (MaterialId, RevisionNo, PublicId, CreatedByUserId)
                VALUES ({materialId}, {revisionNo}, CONVERT(nvarchar(36), NEWID()), {actorId});
            INSERT ops.AuditEvent (ActorUserId, EventCode, EntityKind, EntityPublicId, Outcome)
                VALUES ({actorId}, 'update_published', 'update', {publicId}, 'succeeded');
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return version;
    }

    public async Task<FeatureComment[]> GetCommentsAsync(string materialKind, string materialPublicId,
        string? rootPublicId, int page, int pageSize, CancellationToken cancellationToken)
    {
        var rows = rootPublicId is null
            ? await database.Database.SqlQuery<CommentRow>($"""
                SELECT comment.PublicId AS Id, material.Kind AS MaterialType, material.PublicId AS MaterialId,
                       root.PublicId AS RootId, reply.PublicId AS ReplyToCommentId,
                       author.PublicId AS AuthorId, COALESCE(profile.DisplayName, N'Пользователь') AS AuthorName,
                       avatar.PublicId AS AvatarId,
                       CASE WHEN comment.RemovedAtUtc IS NOT NULL OR visibility.CommentId IS NOT NULL THEN CAST(NULL AS nvarchar(2000)) ELSE comment.Body END AS Text,
                       comment.CreatedAtUtc AS CreatedAt, comment.EditedAtUtc AS EditedAt,
                       CAST(CASE WHEN comment.RemovedAtUtc IS NOT NULL OR visibility.CommentId IS NOT NULL THEN 1 ELSE 0 END AS bit) AS IsPlaceholder,
                       (SELECT COUNT(*) FROM social.Comment AS child WHERE child.RootId = comment.CommentId AND child.RemovedAtUtc IS NULL) AS RepliesCount
                FROM social.Comment AS comment
                INNER JOIN content.Material AS material ON material.MaterialId = comment.MaterialId
                LEFT JOIN social.Comment AS root ON root.CommentId = comment.RootId
                LEFT JOIN social.Comment AS reply ON reply.CommentId = comment.ReplyToCommentId
                LEFT JOIN [account].UserAccount AS author ON author.UserId = comment.AuthorId AND author.[Status] = 'active'
                LEFT JOIN [account].UserProfile AS profile ON profile.UserId = author.UserId
                LEFT JOIN media.Asset AS avatar ON avatar.AssetId = profile.AvatarMediaId AND avatar.[State] = 'ready'
                LEFT JOIN social.CommentVisibility AS visibility ON visibility.CommentId = comment.CommentId
                WHERE material.Kind = {materialKind} AND material.PublicId = {materialPublicId}
                  AND material.[Status] = 'published' AND material.FirstPublishedAtUtc <= SYSUTCDATETIME()
                  AND comment.RootId IS NULL AND (comment.RemovedAtUtc IS NULL OR EXISTS
                      (SELECT 1 FROM social.Comment AS child WHERE child.RootId = comment.CommentId AND child.RemovedAtUtc IS NULL))
                ORDER BY comment.CreatedAtUtc DESC, comment.CommentId DESC
                OFFSET {(page - 1L) * pageSize} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
                """).ToArrayAsync(cancellationToken)
            : await database.Database.SqlQuery<CommentRow>($"""
                SELECT comment.PublicId AS Id, material.Kind AS MaterialType, material.PublicId AS MaterialId,
                       root.PublicId AS RootId, reply.PublicId AS ReplyToCommentId,
                       author.PublicId AS AuthorId, COALESCE(profile.DisplayName, N'Пользователь') AS AuthorName,
                       avatar.PublicId AS AvatarId,
                       CASE WHEN comment.RemovedAtUtc IS NOT NULL OR visibility.CommentId IS NOT NULL THEN CAST(NULL AS nvarchar(2000)) ELSE comment.Body END AS Text,
                       comment.CreatedAtUtc AS CreatedAt, comment.EditedAtUtc AS EditedAt,
                       CAST(CASE WHEN comment.RemovedAtUtc IS NOT NULL OR visibility.CommentId IS NOT NULL THEN 1 ELSE 0 END AS bit) AS IsPlaceholder,
                       CAST(0 AS bigint) AS RepliesCount
                FROM social.Comment AS comment
                INNER JOIN content.Material AS material ON material.MaterialId = comment.MaterialId
                INNER JOIN social.Comment AS root ON root.CommentId = comment.RootId
                LEFT JOIN social.Comment AS reply ON reply.CommentId = comment.ReplyToCommentId
                LEFT JOIN [account].UserAccount AS author ON author.UserId = comment.AuthorId AND author.[Status] = 'active'
                LEFT JOIN [account].UserProfile AS profile ON profile.UserId = author.UserId
                LEFT JOIN media.Asset AS avatar ON avatar.AssetId = profile.AvatarMediaId AND avatar.[State] = 'ready'
                LEFT JOIN social.CommentVisibility AS visibility ON visibility.CommentId = comment.CommentId
                WHERE material.Kind = {materialKind} AND material.PublicId = {materialPublicId}
                  AND material.[Status] = 'published' AND material.FirstPublishedAtUtc <= SYSUTCDATETIME()
                  AND root.PublicId = {rootPublicId}
                  AND (comment.RemovedAtUtc IS NULL OR EXISTS
                      (SELECT 1 FROM social.Comment AS child WHERE child.ReplyToCommentId = comment.CommentId AND child.RemovedAtUtc IS NULL))
                ORDER BY comment.CreatedAtUtc, comment.CommentId
                OFFSET {(page - 1L) * pageSize} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
                """).ToArrayAsync(cancellationToken);

        return rows.Select(row => new FeatureComment(row.Id, row.MaterialType, row.MaterialId, row.RootId,
            row.ReplyToCommentId, new FeatureCommentAuthor(row.AuthorId, row.AuthorId is null ? "Удалённый пользователь" : row.AuthorName,
                row.AvatarId is null ? null : $"/api/images/{row.AvatarId}", row.AuthorId is null), row.Text,
            new DateTimeOffset(DateTime.SpecifyKind(row.CreatedAt, DateTimeKind.Utc)),
            row.EditedAt is null ? null : new DateTimeOffset(DateTime.SpecifyKind(row.EditedAt.Value, DateTimeKind.Utc)),
            row.IsPlaceholder, row.RepliesCount)).ToArray();
    }

    public async Task<(string Kind, string PublicId)?> GetCommentMaterialAsync(string rootPublicId,
        CancellationToken cancellationToken)
    {
        var row = await database.Database.SqlQuery<CommentMaterialRow>($"""
            SELECT material.Kind, material.PublicId FROM social.Comment AS comment
            INNER JOIN content.Material AS material ON material.MaterialId = comment.MaterialId
            WHERE comment.PublicId = {rootPublicId} AND comment.RootId IS NULL
              AND material.[Status] = 'published' AND material.FirstPublishedAtUtc <= SYSUTCDATETIME()
            """).SingleOrDefaultAsync(cancellationToken);
        return row is null ? null : (row.Kind, row.PublicId);
    }

    public async Task<FeatureReactionType[]> GetReactionTypesAsync(CancellationToken cancellationToken) =>
        await database.Database.SqlQuery<ReactionTypeRow>($"""
            SELECT Code AS Id, Label, IconKey FROM social.ReactionType WHERE IsActive = 1 ORDER BY SortOrder
            """).Select(row => new FeatureReactionType(row.Id, row.Label, row.IconKey)).ToArrayAsync(cancellationToken);

    public async Task<FeatureComment> CreateCommentAsync(string materialKind, string materialPublicId, long userId,
        string text, string? rootPublicId, string? replyPublicId, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var materialId = await database.Database.SqlQuery<long>($"""
            SELECT MaterialId AS Value FROM content.Material
            WHERE Kind = {materialKind} AND PublicId = {materialPublicId} AND [Status] = 'published'
              AND FirstPublishedAtUtc <= SYSUTCDATETIME()
            """).SingleOrDefaultAsync(cancellationToken);
        if (materialId == 0) throw new FeatureStoreException(404, "material_not_found");
        var enabled = await database.Database.SqlQuery<bool>($"""
            SELECT CommentsEnabled AS Value FROM content.Material WHERE MaterialId = {materialId}
            """).SingleAsync(cancellationToken);
        if (!enabled) throw new FeatureStoreException(403, "commenting_disabled");
        var banned = await database.Database.SqlQuery<bool>($"""
            SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM social.CommentRestriction
                WHERE UserId = {userId} AND (ExpiresAtUtc IS NULL OR ExpiresAtUtc > SYSUTCDATETIME())) THEN 1 ELSE 0 END AS bit) AS Value
            """).SingleAsync(cancellationToken);
        if (banned) throw new FeatureStoreException(403, "comment_banned");

        long? rootId = null;
        long? replyId = null;
        if (rootPublicId is not null && replyPublicId is not null)
        {
            var parent = await database.Database.SqlQuery<CommentParentRow>($"""
                SELECT root.CommentId AS RootId, reply.CommentId AS ReplyId
                FROM social.Comment AS root
                INNER JOIN social.Comment AS reply ON reply.MaterialId = root.MaterialId
                WHERE root.MaterialId = {materialId} AND root.PublicId = {rootPublicId} AND root.RootId IS NULL
                  AND reply.PublicId = {replyPublicId} AND (reply.CommentId = root.CommentId OR reply.RootId = root.CommentId)
                  AND root.RemovedAtUtc IS NULL AND reply.RemovedAtUtc IS NULL
                """).SingleOrDefaultAsync(cancellationToken);
            if (parent is null) throw new FeatureStoreException(404, "comment_parent_not_found");
            rootId = parent.RootId;
            replyId = parent.ReplyId;
        }
        else if (rootPublicId is not null || replyPublicId is not null)
        {
            throw new FeatureStoreException(400, "invalid_comment_thread");
        }

        var publicId = Guid.NewGuid().ToString("N");
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT social.Comment (PublicId, MaterialId, AuthorId, RootId, ReplyToCommentId, Body)
            VALUES ({publicId}, {materialId}, {userId}, {rootId}, {replyId}, {text});
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        var created = await GetCommentByIdAsync(publicId, cancellationToken)
            ?? throw new FeatureStoreException(500, "created_comment_not_found");
        return created;
    }

    public async Task<FeatureComment?> GetCommentByIdAsync(string publicId, CancellationToken cancellationToken)
    {
        var row = await database.Database.SqlQuery<CommentRow>($"""
            SELECT comment.PublicId AS Id, material.Kind AS MaterialType, material.PublicId AS MaterialId,
                   root.PublicId AS RootId, reply.PublicId AS ReplyToCommentId,
                   author.PublicId AS AuthorId, COALESCE(profile.DisplayName, N'Пользователь') AS AuthorName,
                   avatar.PublicId AS AvatarId,
                   CASE WHEN comment.RemovedAtUtc IS NOT NULL OR visibility.CommentId IS NOT NULL THEN CAST(NULL AS nvarchar(2000)) ELSE comment.Body END AS Text,
                   comment.CreatedAtUtc AS CreatedAt, comment.EditedAtUtc AS EditedAt,
                   CAST(CASE WHEN comment.RemovedAtUtc IS NOT NULL OR visibility.CommentId IS NOT NULL THEN 1 ELSE 0 END AS bit) AS IsPlaceholder,
                   (SELECT COUNT(*) FROM social.Comment AS child WHERE child.RootId = COALESCE(comment.RootId, comment.CommentId) AND child.RemovedAtUtc IS NULL) AS RepliesCount
            FROM social.Comment AS comment
            INNER JOIN content.Material AS material ON material.MaterialId = comment.MaterialId
            LEFT JOIN social.Comment AS root ON root.CommentId = comment.RootId
            LEFT JOIN social.Comment AS reply ON reply.CommentId = comment.ReplyToCommentId
            LEFT JOIN [account].UserAccount AS author ON author.UserId = comment.AuthorId AND author.[Status] = 'active'
            LEFT JOIN [account].UserProfile AS profile ON profile.UserId = author.UserId
            LEFT JOIN media.Asset AS avatar ON avatar.AssetId = profile.AvatarMediaId AND avatar.[State] = 'ready'
            LEFT JOIN social.CommentVisibility AS visibility ON visibility.CommentId = comment.CommentId
            WHERE comment.PublicId = {publicId}
            """).SingleOrDefaultAsync(cancellationToken);
        return row is null ? null : ToFeatureComment(row);
    }

    public async Task<bool> IsPublishedMaterialAsync(string kind, string publicId, CancellationToken cancellationToken) =>
        await database.Database.SqlQuery<bool>($"""
            SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM content.Material
            WHERE Kind = {kind} AND PublicId = {publicId} AND [Status] = 'published'
                AND FirstPublishedAtUtc <= SYSUTCDATETIME()) THEN 1 ELSE 0 END AS bit) AS Value
            """).SingleAsync(cancellationToken);

    public async Task<FeatureReactionCounts?> GetReactionCountsAsync(string newsPublicId, long? userId,
        CancellationToken cancellationToken)
    {
        if (!await IsPublishedMaterialAsync("news", newsPublicId, cancellationToken)) return null;
        var rows = await database.Database.SqlQuery<ReactionCountRow>($"""
            SELECT type.Code AS Id, type.Label, type.IconKey, COUNT_BIG(reaction.UserId) AS Count,
                   CAST(CASE WHEN reaction.UserId = {userId} THEN 1 ELSE 0 END AS bit) AS IsMine
            FROM social.ReactionType AS type
            LEFT JOIN social.NewsReaction AS reaction ON reaction.TypeCode = type.Code
                AND reaction.NewsId = (SELECT MaterialId FROM content.Material WHERE PublicId = {newsPublicId})
            WHERE type.IsActive = 1 GROUP BY type.Code, type.Label, type.IconKey, type.SortOrder, reaction.UserId
            ORDER BY type.SortOrder
            """).ToArrayAsync(cancellationToken);
        return new FeatureReactionCounts(rows.Select(row => new FeatureReactionType(row.Id, row.Label, row.IconKey)).ToArray(),
            rows.GroupBy(row => row.Id).Select(group => new FeatureReactionCount(group.Key, group.First().Label,
                group.First().IconKey, group.Sum(item => item.Count), group.Any(item => item.IsMine))).ToArray());
    }

    public async Task SetReactionAsync(string newsPublicId, long userId, string typeId, CancellationToken cancellationToken)
    {
        var newsId = await database.Database.SqlQuery<long>($"""
            SELECT MaterialId AS Value FROM content.Material
            WHERE Kind = 'news' AND PublicId = {newsPublicId} AND [Status] = 'published' AND FirstPublishedAtUtc <= SYSUTCDATETIME()
            """).SingleOrDefaultAsync(cancellationToken);
        if (newsId == 0) throw new FeatureStoreException(404, "news_not_found");
        var exists = await database.Database.SqlQuery<bool>($"""
            SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM social.ReactionType WHERE Code = {typeId} AND IsActive = 1)
              THEN 1 ELSE 0 END AS bit) AS Value
            """).SingleAsync(cancellationToken);
        if (!exists) throw new FeatureStoreException(422, "reaction_type_unavailable");
        await database.Database.ExecuteSqlInterpolatedAsync($"EXEC social.usp_SetNewsReaction @NewsId={newsId}, @UserId={userId}, @TypeCode={typeId}", cancellationToken);
    }

    public Task RemoveReactionAsync(string newsPublicId, long userId, CancellationToken cancellationToken) =>
        database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE reaction FROM social.NewsReaction AS reaction
            INNER JOIN content.Material AS material ON material.MaterialId = reaction.NewsId
            WHERE material.PublicId = {newsPublicId} AND material.Kind = 'news' AND material.[Status] = 'published'
              AND material.FirstPublishedAtUtc <= SYSUTCDATETIME() AND reaction.UserId = {userId}
            """, cancellationToken);

    public async Task<bool> DeleteOwnCommentAsync(string publicId, long userId, CancellationToken cancellationToken)
    {
        var changed = await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE comment SET Body = NULL, RemovedAtUtc = SYSUTCDATETIME()
            FROM social.Comment AS comment
            INNER JOIN content.Material AS material ON material.MaterialId = comment.MaterialId
            WHERE comment.PublicId = {publicId} AND comment.AuthorId = {userId} AND comment.RemovedAtUtc IS NULL
              AND material.[Status] = 'published' AND material.FirstPublishedAtUtc <= SYSUTCDATETIME();
            """, cancellationToken);
        return changed > 0;
    }

    public async Task<bool> EditOwnCommentAsync(string publicId, long userId, string text, CancellationToken cancellationToken)
    {
        var banned = await database.Database.SqlQuery<bool>($"""
            SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM social.CommentRestriction
              WHERE UserId = {userId} AND (ExpiresAtUtc IS NULL OR ExpiresAtUtc > SYSUTCDATETIME())) THEN 1 ELSE 0 END AS bit) AS Value
            """).SingleAsync(cancellationToken);
        if (banned) throw new FeatureStoreException(403, "comment_banned");
        var changed = await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE comment SET Body = {text}, EditedAtUtc = SYSUTCDATETIME()
            FROM social.Comment AS comment
            INNER JOIN content.Material AS material ON material.MaterialId = comment.MaterialId
            WHERE comment.PublicId = {publicId} AND comment.AuthorId = {userId} AND comment.RemovedAtUtc IS NULL
              AND material.[Status] = 'published' AND material.FirstPublishedAtUtc <= SYSUTCDATETIME();
            """, cancellationToken);
        return changed > 0;
    }

    public async Task<FeatureComment[]> GetModerationCommentsAsync(string status, int page, int pageSize,
        CancellationToken cancellationToken)
    {
        var rows = await database.Database.SqlQuery<string>($"""
            SELECT comment.PublicId AS Value FROM social.Comment AS comment
            INNER JOIN content.Material AS material ON material.MaterialId = comment.MaterialId
            LEFT JOIN social.CommentVisibility AS visibility ON visibility.CommentId = comment.CommentId
            WHERE material.[Status] = 'published' AND material.FirstPublishedAtUtc <= SYSUTCDATETIME()
              AND (({status} = 'hidden' AND visibility.CommentId IS NOT NULL)
                OR ({status} = 'visible' AND visibility.CommentId IS NULL AND comment.RemovedAtUtc IS NULL))
            ORDER BY comment.CreatedAtUtc DESC, comment.CommentId DESC
            OFFSET {(page - 1L) * pageSize} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
            """).ToArrayAsync(cancellationToken);
        var result = new List<FeatureComment>(rows.Length);
        foreach (var id in rows)
        {
            var row = await GetCommentByIdAsync(id, cancellationToken);
            if (row is not null) result.Add(row);
        }
        return result.ToArray();
    }

    public async Task<bool> SetCommentHiddenAsync(string commentPublicId, long moderatorId, bool hidden,
        CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var commentId = await database.Database.SqlQuery<long>($"""
            SELECT CommentId AS Value FROM social.Comment WHERE PublicId = {commentPublicId}
            """).SingleOrDefaultAsync(cancellationToken);
        if (commentId == 0) return false;
        if (hidden)
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                IF NOT EXISTS (SELECT 1 FROM social.CommentVisibility WHERE CommentId = {commentId})
                    INSERT social.CommentVisibility (CommentId, HiddenById) VALUES ({commentId}, {moderatorId});
                """, cancellationToken);
        }
        else
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM social.CommentVisibility WHERE CommentId = {commentId}", cancellationToken);
        }
        var kind = hidden ? "comment_hidden" : "comment_restored";
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT ops.AuditEvent (ActorUserId, EventCode, EntityKind, EntityPublicId, Outcome)
            VALUES ({moderatorId}, {kind}, 'comment', {commentPublicId}, 'succeeded');
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return true;
    }

    private static FeatureComment ToFeatureComment(CommentRow row) => new(row.Id, row.MaterialType, row.MaterialId,
        row.RootId, row.ReplyToCommentId, new FeatureCommentAuthor(row.AuthorId,
            row.AuthorId is null ? "Удалённый пользователь" : row.AuthorName,
            row.AvatarId is null ? null : $"/api/images/{row.AvatarId}", row.AuthorId is null), row.Text,
        new DateTimeOffset(DateTime.SpecifyKind(row.CreatedAt, DateTimeKind.Utc)),
        row.EditedAt is null ? null : new DateTimeOffset(DateTime.SpecifyKind(row.EditedAt.Value, DateTimeKind.Utc)),
        row.IsPlaceholder, row.RepliesCount);

    private static FeatureCmsNews ToFeatureCmsNews(CmsNewsRow row) => new(row.Id, row.Status, row.EditVersion,
        row.CommentsEnabled, row.ScheduledAt is null ? null : new DateTimeOffset(DateTime.SpecifyKind(row.ScheduledAt.Value, DateTimeKind.Utc)),
        row.DraftTitle, row.DraftSummary, row.DraftBody, row.DraftCoverId, row.DraftCoverAlt, row.DraftCoverCaption,
        row.PublishedTitle, row.PublishedSummary, row.PublishedBody, row.PublishedCoverId, row.PublishedCoverAlt,
        row.PublishedCoverCaption, row.PublishedAt is null ? null : new DateTimeOffset(DateTime.SpecifyKind(row.PublishedAt.Value, DateTimeKind.Utc)));

    private sealed record CommentRow(string Id, string MaterialType, string MaterialId, string? RootId, string? ReplyToCommentId,
        string? AuthorId, string AuthorName, string? AvatarId, string? Text, DateTime CreatedAt, DateTime? EditedAt,
        bool IsPlaceholder, long RepliesCount);
    private sealed record CommentParentRow(long RootId, long ReplyId);
    private sealed record CommentMaterialRow(string Kind, string PublicId);
    private sealed record ReactionTypeRow(string Id, string Label, string IconKey);
    private sealed record MaterialStateRow(string Status, long EditVersion);
    private sealed record CmsNewsRow(string Id, string Status, long EditVersion, bool CommentsEnabled, DateTime? ScheduledAt,
        string? DraftTitle, string? DraftSummary, string? DraftCoverId, string? DraftBody, string? DraftCoverAlt, string? DraftCoverCaption,
        string? PublishedTitle, string? PublishedSummary, string? PublishedCoverId, string? PublishedBody,
        string? PublishedCoverAlt, string? PublishedCoverCaption, DateTime? PublishedAt);
    private sealed record MediaRow(string Id, string FileName, string MimeType, int SizeBytes, DateTime CreatedAt, long UsageCount, string StorageKey);
    private sealed record MediaDeleteRow(long AssetId, string StorageKey);
    private sealed record MediaReferenceRow(string Kind, string ResourceId, string Scope, string Title);
    private sealed record CmsUpdateRow(long MaterialId, string Id, string Status, long EditVersion, bool CommentsEnabled,
        string? DraftTitle, string? DraftSummary, string? DraftCoverId, string? DraftVersion, DateOnly? DraftReleaseDate,
        string? PublishedTitle, string? PublishedSummary, string? PublishedCoverId, string? PublishedVersion,
        DateOnly? PublishedReleaseDate, DateTime? PublishedAt);
    private sealed record CmsSectionRow(string Slot, string Code, string BodyMarkdown);
    private sealed record ReactionCountRow(string Id, string Label, string IconKey, long Count, bool IsMine);
}

public sealed record FeatureCommentAuthor(string? Id, string DisplayName, string? AvatarUrl, bool Deleted);
public sealed record FeatureComment(string Id, string MaterialType, string MaterialId, string? RootId, string? ReplyToCommentId,
    FeatureCommentAuthor Author, string? Text, DateTimeOffset CreatedAt, DateTimeOffset? EditedAt, bool IsPlaceholder, long RepliesCount);
public sealed record FeatureReactionType(string Id, string Label, string IconKey);
public sealed record FeatureReactionCount(string Id, string Label, string IconKey, long Count, bool IsMine);
public sealed record FeatureReactionCounts(FeatureReactionType[] Types, FeatureReactionCount[] Items);
public sealed record FeatureMedia(string Id, string OriginalFileName, string MimeType, int SizeBytes, string Url);
public sealed record FeatureMediaRecord(string Id, string FileName, string MimeType, int SizeBytes, DateTime CreatedAt,
    long UsageCount, string StorageKey);
public sealed record FeatureMediaReference(string Kind, string ResourceId, string Scope, string Title);
public sealed record FeatureCmsNews(string Id, string Status, long EditVersion, bool CommentsEnabled, DateTimeOffset? ScheduledAt,
    string? DraftTitle, string? DraftSummary, string? DraftBody, string? DraftCoverId, string? DraftCoverAlt, string? DraftCoverCaption,
    string? PublishedTitle, string? PublishedSummary, string? PublishedBody, string? PublishedCoverId, string? PublishedCoverAlt,
    string? PublishedCoverCaption, DateTimeOffset? PublishedAt);
public sealed class FeatureStoreException(int statusCode, string code) : Exception(code)
{
    public int StatusCode { get; } = statusCode;
}
