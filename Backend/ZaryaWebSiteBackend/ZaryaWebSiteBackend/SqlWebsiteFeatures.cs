// Модуль SqlWebsiteFeatures.cs — операции CMS, обсуждений и профилей в SQL Server.
using Microsoft.EntityFrameworkCore;
using System.Security.Cryptography;
using System.Text.Json;
using ZaryaWebSite.StorageProvider;

namespace ZaryaWebSite.WebApi;

// Класс SqlWebsiteFeatures — операции CMS, обсуждений и профилей в SQL Server.
// Зависимости: database — подключение к данным.
/// <summary>SQL-backed operations that need a local account id as well as the Keycloak subject.</summary>
public sealed class SqlWebsiteFeatures(PublicationDbContext database)
{
    // EnsureAccountAsync — находит либо создаёт локальную запись по поставщику и субъекту входа.
    // Вход: issuer — поставщик удостоверения; subject — идентификатор у поставщика входа; role — назначаемая роль; displayName — имя для отображения; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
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

    // SetDisplayNameAsync — устанавливает отображаемое имя.
    // Вход: userId — ключ пользователя; displayName — имя для отображения; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public Task SetDisplayNameAsync(long userId, string displayName, CancellationToken cancellationToken) =>
        database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE [account].UserProfile SET DisplayName = {displayName}, UpdatedAtUtc = SYSUTCDATETIME()
            WHERE UserId = {userId};
            IF @@ROWCOUNT = 0 INSERT [account].UserProfile (UserId, DisplayName) VALUES ({userId}, {displayName});
            """, cancellationToken);

    // GetDisplayNameAsync — получает отображаемое имя.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
    public Task<string?> GetDisplayNameAsync(long userId, CancellationToken cancellationToken) =>
        database.Database.SqlQuery<string?>($"SELECT DisplayName AS Value FROM [account].UserProfile WHERE UserId = {userId}")
            .SingleOrDefaultAsync(cancellationToken);

    // GetAvatarIdAsync — получает ключ аватара.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
    public Task<string?> GetAvatarIdAsync(long userId, CancellationToken cancellationToken) => database.Database.SqlQuery<string?>($"""
        SELECT asset.PublicId AS Value FROM [account].UserProfile profile LEFT JOIN media.Asset asset ON asset.AssetId = profile.AvatarMediaId
        WHERE profile.UserId = {userId}
        """).SingleOrDefaultAsync(cancellationToken);

    // SetAvatarAsync — устанавливает аватар.
    // Вход: userId — ключ пользователя; mediaId — ключ для поиска media; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task SetAvatarAsync(long userId, string? mediaId, CancellationToken cancellationToken)
    {
        long? assetId = null;
        if (mediaId is not null)
        {
            assetId = await database.Database.SqlQuery<long>($"SELECT AssetId AS Value FROM media.Asset WHERE PublicId = {mediaId} AND State = 'ready'").SingleOrDefaultAsync(cancellationToken);
            if (assetId == 0) throw new FeatureStoreException(404, "media_not_found");
        }
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE [account].UserProfile SET AvatarMediaId = {assetId}, UpdatedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId};
            IF @@ROWCOUNT = 0 INSERT [account].UserProfile (UserId, DisplayName, AvatarMediaId) VALUES ({userId}, N'Пользователь', {assetId});
            """, cancellationToken);
    }

    // GetMediaAsync — получает медиатеку.
    // Вход: publicId — внешний ключ ресурса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureMediaRecord? или null при отсутствии данных.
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

    // ListMediaAsync — выбирает список медиатеку.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureMediaRecord[].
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

    // DeleteMediaAsync — удаляет медиатеку.
    // Вход: publicId — внешний ключ ресурса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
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

    // GetMediaReferencesAsync — получает ссылки на файл.
    // Вход: publicId — внешний ключ ресурса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureMediaReference[].
    public async Task<FeatureMediaReference[]> GetMediaReferencesAsync(string publicId, CancellationToken cancellationToken)
    {
        var assetId = await database.Database.SqlQuery<long>($"SELECT AssetId AS Value FROM media.Asset WHERE PublicId = {publicId} AND [State] = 'ready'")
            .SingleOrDefaultAsync(cancellationToken);
        if (assetId == 0) return [];
        var rows = await database.Database.SqlQuery<MediaReferenceRow>($"""
            SELECT material.Kind AS Kind, material.PublicId AS ResourceId,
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
            UNION ALL
            SELECT 'presskit', resource.ResourceKey, CASE media.Slot WHEN 'P' THEN 'published' ELSE 'draft' END, N'Press kit'
            FROM site.PressKitMedia AS media INNER JOIN site.Resource AS resource ON resource.ResourceId = media.ResourceId
            WHERE media.AssetId = {assetId}
            UNION ALL
            SELECT 'presskit', archive.PublicId, 'archive', N'Press kit archive'
            FROM site.PressKitArchiveEntry AS entry INNER JOIN site.PressKitArchive AS archive ON archive.ArchiveId = entry.ArchiveId
            WHERE entry.AssetId = {assetId}
            UNION ALL
            SELECT 'other', CONVERT(nvarchar(128), profile.UserId), 'published', N'User avatar'
            FROM [account].UserProfile AS profile WHERE profile.AvatarMediaId = {assetId}
            UNION ALL
            SELECT 'other', N'main', 'published', N'Default news cover'
            FROM media.PublicSettings AS settings WHERE settings.DefaultNewsCoverId = {assetId}
            """).ToArrayAsync(cancellationToken);
        return rows.Select(item => new FeatureMediaReference(item.Kind, item.ResourceId, item.Scope, item.Title)).ToArray();
    }

    // UploadMediaAsync — загружает на сервер медиатеку.
    // Вход: storagePath — Storage Path; originalName — Original Name; mimeType — Mime Type; bytes — двоичные данные; userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureMedia.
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

    // SaveNewsDraftAsync — сохраняет черновик новости.
    // Вход: actorId — инициатор изменения; publicId — внешний ключ ресурса; expectedVersion — версия для обнаружения конфликта правок; title — заголовок материала; summary — краткое содержание; bodyMarkdown — Body Markdown; coverMediaId — ключ для поиска coverMedia; coverAlt — обложку Alt; coverCaption — обложку Caption; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: (string Id, long EditVersion).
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
        await SaveRevisionValuesAsync(materialId, revisionNo, new Dictionary<string, object?>
        {
            ["title"] = title, ["summary"] = summary, ["bodyMarkdown"] = bodyMarkdown,
            ["coverMediaId"] = coverMediaId, ["coverAlt"] = coverAlt, ["coverCaption"] = coverCaption
        }, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return (id, version);
    }

    // GetCmsNewsAsync — получает новости редактора.
    // Вход: publicId — внешний ключ ресурса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureCmsNews? или null при отсутствии данных.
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

    // ListCmsNewsAsync — выбирает список новости редактора.
    // Вход: status — состояние или код ответа; page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureCmsNews[].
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

    // PublishNewsAsync — публикует новости.
    // Вход: publicId — внешний ключ ресурса; actorId — инициатор изменения; expectedVersion — версия для обнаружения конфликта правок; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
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
            UPDATE target SET Title = source.Title, Summary = source.Summary, CoverMediaId = source.CoverMediaId,
                SavedAtUtc = SYSUTCDATETIME()
            FROM content.MaterialContent AS target
            INNER JOIN content.MaterialContent AS source ON source.MaterialId = target.MaterialId AND source.Slot = 'D'
            WHERE target.MaterialId = {materialId} AND target.Slot = 'P';
            IF @@ROWCOUNT = 0 INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId)
                SELECT MaterialId, 'P', Title, Summary, CoverMediaId FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D';
            UPDATE target SET BodyMarkdown = source.BodyMarkdown, CoverAlt = source.CoverAlt, CoverCaption = source.CoverCaption
            FROM content.NewsContent AS target
            INNER JOIN content.NewsContent AS source ON source.MaterialId = target.MaterialId AND source.Slot = 'D'
            WHERE target.MaterialId = {materialId} AND target.Slot = 'P';
            IF @@ROWCOUNT = 0 INSERT content.NewsContent (MaterialId, Slot, BodyMarkdown, CoverAlt, CoverCaption)
                SELECT MaterialId, 'P', BodyMarkdown, CoverAlt, CoverCaption FROM content.NewsContent WHERE MaterialId = {materialId} AND Slot = 'D';
            DELETE FROM content.InlineMedia WHERE MaterialId = {materialId} AND Slot = 'P';
            INSERT content.InlineMedia (MaterialId, Slot, AssetId)
                SELECT MaterialId, 'P', AssetId FROM content.InlineMedia WHERE MaterialId = {materialId} AND Slot = 'D';
            """, cancellationToken);
        var version = state.EditVersion + 1;
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.Material SET [Status] = 'published', FirstPublishedAtUtc = COALESCE(FirstPublishedAtUtc, SYSUTCDATETIME()),
                EditVersion = {version} WHERE MaterialId = {materialId};
            DELETE FROM content.PublicationSchedule WHERE MaterialId = {materialId};
            DELETE FROM content.InlineMedia WHERE MaterialId = {materialId} AND Slot = 'D';
            DELETE FROM content.NewsContent WHERE MaterialId = {materialId} AND Slot = 'D';
            DELETE FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D';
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

    // SaveRevisionValuesAsync — сохраняет значения полей редакции.
    // Вход: materialId — ключ материала; revisionNo — редакцию No; values — Values; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    private async Task SaveRevisionValuesAsync(long materialId, int revisionNo, IReadOnlyDictionary<string, object?> values,
        CancellationToken cancellationToken)
    {
        foreach (var (path, value) in values)
        {
            var json = JsonSerializer.Serialize(value);
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT content.RevisionChange (MaterialId, RevisionNo, FieldPath, ChangeKind, BeforeValue, AfterValue)
                VALUES ({materialId}, {revisionNo}, {path}, 'added', NULL, {json});
                """, cancellationToken);
        }
    }

    // ListMaterialRevisionsAsync — выбирает список редакции материала.
    // Вход: kind — разновидность объекта; publicId — внешний ключ ресурса; page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: object[]? или null при отсутствии данных.
    public async Task<object[]?> ListMaterialRevisionsAsync(string kind, string publicId, int page, int pageSize,
        CancellationToken cancellationToken)
    {
        var materialId = await database.Database.SqlQuery<long>($"SELECT MaterialId AS Value FROM content.Material WHERE Kind = {kind} AND PublicId = {publicId}").SingleOrDefaultAsync(cancellationToken);
        if (materialId == 0) return null;
        var rows = await database.Database.SqlQuery<RevisionSummaryRow>($"""
            SELECT revision.PublicId AS Id, revision.RevisionNo, revision.CreatedAtUtc AS CreatedAt,
                   COALESCE(actor.PublicId, N'') AS ChangedBy, CAST(CASE WHEN revision.RestoredFromNo IS NULL THEN 0 ELSE 1 END AS bit) AS IsRestore
            FROM content.Revision AS revision LEFT JOIN [account].UserAccount AS actor ON actor.UserId = revision.CreatedByUserId
            WHERE revision.MaterialId = {materialId}
            ORDER BY revision.RevisionNo DESC
            OFFSET {(page - 1L) * pageSize} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
            """).ToArrayAsync(cancellationToken);
        var result = new List<object>(rows.Length);
        foreach (var row in rows)
        {
            var fields = await database.Database.SqlQuery<string>($"SELECT FieldPath AS Value FROM content.RevisionChange WHERE MaterialId = {materialId} AND RevisionNo = {row.RevisionNo} ORDER BY FieldPath").ToArrayAsync(cancellationToken);
            result.Add(new { revision = new { row.Id, createdAt = new DateTimeOffset(DateTime.SpecifyKind(row.CreatedAt, DateTimeKind.Utc)), row.ChangedBy, changedFields = fields, row.IsRestore } });
        }
        return result.ToArray();
    }

    // GetMaterialRevisionAsync — получает редакцию материала.
    // Вход: kind — разновидность объекта; publicId — внешний ключ ресурса; revisionId — ключ для поиска revision; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: object? или null при отсутствии данных.
    public async Task<object?> GetMaterialRevisionAsync(string kind, string publicId, string revisionId,
        CancellationToken cancellationToken)
    {
        var revision = await database.Database.SqlQuery<RevisionSummaryRow>($"""
            SELECT revision.PublicId AS Id, revision.RevisionNo, revision.CreatedAtUtc AS CreatedAt,
                   COALESCE(actor.PublicId, N'') AS ChangedBy, CAST(CASE WHEN revision.RestoredFromNo IS NULL THEN 0 ELSE 1 END AS bit) AS IsRestore
            FROM content.Revision AS revision INNER JOIN content.Material AS material ON material.MaterialId = revision.MaterialId
            LEFT JOIN [account].UserAccount AS actor ON actor.UserId = revision.CreatedByUserId
            WHERE material.Kind = {kind} AND material.PublicId = {publicId} AND revision.PublicId = {revisionId}
            """).SingleOrDefaultAsync(cancellationToken);
        if (revision is null) return null;
        var values = await database.Database.SqlQuery<RevisionValueRow>($"SELECT FieldPath, AfterValue FROM content.RevisionChange WHERE RevisionNo = {revision.RevisionNo} AND MaterialId = (SELECT MaterialId FROM content.Material WHERE Kind = {kind} AND PublicId = {publicId})").ToArrayAsync(cancellationToken);
        var strings = values.ToDictionary(value => value.FieldPath, value => value.AfterValue is null ? null : JsonSerializer.Deserialize<string?>(value.AfterValue));
        object content = kind == "news"
            ? new { title = Get("title"), summary = Get("summary"), bodyMarkdown = Get("bodyMarkdown"), coverMediaId = Get("coverMediaId"), coverAlt = Get("coverAlt"), coverCaption = Get("coverCaption") }
            : new { title = Get("title"), summary = Get("summary"), version = Get("version"), releaseDate = Get("releaseDate"), coverMediaId = Get("coverMediaId"), sections = strings.Where(pair => pair.Key.StartsWith("sections.", StringComparison.Ordinal)).ToDictionary(pair => pair.Key[9..], pair => pair.Value) };
        return new { revision = new { revision.Id, createdAt = new DateTimeOffset(DateTime.SpecifyKind(revision.CreatedAt, DateTimeKind.Utc)), revision.ChangedBy, changedFields = strings.Keys.ToArray(), revision.IsRestore }, content };
        // Get — получает запрошенную запись.
        // Вход: key — ключ поиска.
        // Результат: string? или null при отсутствии данных.
        string? Get(string key) => strings.GetValueOrDefault(key);
    }

    // CompareMaterialRevisionsAsync — сравнивает редакции материала.
    // Вход: kind — разновидность объекта; publicId — внешний ключ ресурса; fromRevisionId — ключ для поиска fromRevision; toRevisionId — ключ для поиска toRevision; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: object? или null при отсутствии данных.
    public async Task<object?> CompareMaterialRevisionsAsync(string kind, string publicId, string fromRevisionId,
        string toRevisionId, CancellationToken cancellationToken)
    {
        var materialId = await database.Database.SqlQuery<long>($"SELECT MaterialId AS Value FROM content.Material WHERE Kind = {kind} AND PublicId = {publicId}")
            .SingleOrDefaultAsync(cancellationToken);
        if (materialId == 0) return null;
        var revisions = await database.Database.SqlQuery<RevisionPairRow>($"""
            SELECT revision.PublicId AS Id, revision.RevisionNo
            FROM content.Revision AS revision WHERE revision.MaterialId = {materialId}
              AND revision.PublicId IN ({fromRevisionId}, {toRevisionId})
            """).ToArrayAsync(cancellationToken);
        var from = revisions.FirstOrDefault(item => item.Id == fromRevisionId);
        var to = revisions.FirstOrDefault(item => item.Id == toRevisionId);
        if (from is null || to is null) return null;
        var fromValues = await ReadRevisionValues(materialId, from.RevisionNo, cancellationToken);
        var toValues = await ReadRevisionValues(materialId, to.RevisionNo, cancellationToken);
        var changes = fromValues.Keys.Union(toValues.Keys, StringComparer.Ordinal).Order(StringComparer.Ordinal)
            .Select(path =>
            {
                var hasBefore = fromValues.TryGetValue(path, out var before);
                var hasAfter = toValues.TryGetValue(path, out var after);
                var kind = !hasBefore ? "added" : !hasAfter ? "removed" : before == after ? null : "modified";
                return kind is null ? null : new { path, kind, before, after };
            }).Where(change => change is not null).ToArray();
        return new { resourceType = kind, resourceId = publicId, fromRevisionId, toRevisionId, changes };
    }

    // ReadRevisionValues — считывает значения полей редакции.
    // Вход: materialId — ключ материала; revisionNo — редакцию No; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: Dictionary<string, string?> или null при отсутствии данных.
    private async Task<Dictionary<string, string?>> ReadRevisionValues(long materialId, int revisionNo,
        CancellationToken cancellationToken)
    {
        var rows = await database.Database.SqlQuery<RevisionValueRow>($"SELECT FieldPath, AfterValue FROM content.RevisionChange WHERE MaterialId = {materialId} AND RevisionNo = {revisionNo}")
            .ToArrayAsync(cancellationToken);
        return rows.ToDictionary(row => row.FieldPath, row => row.AfterValue is null ? null : JsonSerializer.Deserialize<string?>(row.AfterValue), StringComparer.Ordinal);
    }

    // RestoreMaterialRevisionAsync — восстанавливает редакцию материала.
    // Вход: kind — разновидность объекта; publicId — внешний ключ ресурса; revisionId — ключ для поиска revision; actorId — инициатор изменения; expectedVersion — версия для обнаружения конфликта правок; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
    public async Task<long> RestoreMaterialRevisionAsync(string kind, string publicId, string revisionId, long actorId,
        long expectedVersion, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var materialId = await database.Database.SqlQuery<long>($"SELECT MaterialId AS Value FROM content.Material WITH (UPDLOCK, HOLDLOCK) WHERE Kind = {kind} AND PublicId = {publicId}").SingleOrDefaultAsync(cancellationToken);
        if (materialId == 0) throw new FeatureStoreException(404, "material_not_found");
        var material = await database.Database.SqlQuery<MaterialStateRow>($"SELECT [Status] AS Status, EditVersion FROM content.Material WHERE MaterialId = {materialId}").SingleAsync(cancellationToken);
        if (material.EditVersion != expectedVersion) throw new FeatureStoreException(412, "edit_version_stale");
        if (material.Status is "trashed" or "scheduled") throw new FeatureStoreException(409, "invalid_material_state");
        var revisionNo = await database.Database.SqlQuery<int>($"SELECT RevisionNo AS Value FROM content.Revision WHERE MaterialId = {materialId} AND PublicId = {revisionId}").SingleOrDefaultAsync(cancellationToken);
        if (revisionNo == 0) throw new FeatureStoreException(404, "revision_not_found");
        var values = await database.Database.SqlQuery<RevisionValueRow>($"SELECT FieldPath, AfterValue FROM content.RevisionChange WHERE MaterialId = {materialId} AND RevisionNo = {revisionNo}").ToArrayAsync(cancellationToken);
        var snapshot = values.ToDictionary(value => value.FieldPath, value => value.AfterValue is null ? null : JsonSerializer.Deserialize<string?>(value.AfterValue));
        var coverId = snapshot.GetValueOrDefault("coverMediaId");
        long? coverAssetId = coverId is null ? null : await database.Database.SqlQuery<long>($"SELECT AssetId AS Value FROM media.Asset WHERE PublicId = {coverId} AND State = 'ready'").SingleOrDefaultAsync(cancellationToken);
        if (coverId is not null && coverAssetId is null) throw new FeatureStoreException(422, "cover_media_not_found");
        var title = snapshot.GetValueOrDefault("title") ?? "";
        var summary = snapshot.GetValueOrDefault("summary") ?? "";
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.MaterialContent SET Title = {title}, Summary = {summary}, CoverMediaId = {coverAssetId}, SavedAtUtc = SYSUTCDATETIME()
              WHERE MaterialId = {materialId} AND Slot = 'D';
            IF @@ROWCOUNT = 0 INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId) VALUES ({materialId}, 'D', {title}, {summary}, {coverAssetId});
            """, cancellationToken);
        if (kind == "news")
        {
            var body = snapshot.GetValueOrDefault("bodyMarkdown") ?? ""; var alt = snapshot.GetValueOrDefault("coverAlt"); var caption = snapshot.GetValueOrDefault("coverCaption");
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE content.NewsContent SET BodyMarkdown = {body}, CoverAlt = {alt}, CoverCaption = {caption} WHERE MaterialId = {materialId} AND Slot = 'D';
                IF @@ROWCOUNT = 0 INSERT content.NewsContent (MaterialId, Slot, BodyMarkdown, CoverAlt, CoverCaption) VALUES ({materialId}, 'D', {body}, {alt}, {caption});
                """, cancellationToken);
        }
        else
        {
            var versionLabel = snapshot.GetValueOrDefault("version");
            var releaseDate = DateOnly.TryParse(snapshot.GetValueOrDefault("releaseDate"), out var date) ? date : (DateOnly?)null;
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE content.UpdateContent SET VersionLabel = {versionLabel}, ReleaseDate = {releaseDate} WHERE MaterialId = {materialId} AND Slot = 'D';
                IF @@ROWCOUNT = 0 INSERT content.UpdateContent (MaterialId, Slot, VersionLabel, ReleaseDate) VALUES ({materialId}, 'D', {versionLabel}, {releaseDate});
                DELETE FROM content.UpdateSection WHERE MaterialId = {materialId} AND Slot = 'D';
                """, cancellationToken);
            foreach (var section in snapshot.Where(pair => pair.Key.StartsWith("sections.", StringComparison.Ordinal)))
                await database.Database.ExecuteSqlInterpolatedAsync($"INSERT content.UpdateSection (MaterialId, Slot, SectionCode, BodyMarkdown) VALUES ({materialId}, 'D', {section.Key[9..]}, {section.Value})", cancellationToken);
        }
        var nextVersion = expectedVersion + 1;
        await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE content.Material SET EditVersion = {nextVersion} WHERE MaterialId = {materialId}", cancellationToken);
        var nextRevision = await database.Database.SqlQuery<int>($"SELECT ISNULL(MAX(RevisionNo), 0) + 1 AS Value FROM content.Revision WHERE MaterialId = {materialId}").SingleAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"INSERT content.Revision (MaterialId, RevisionNo, PublicId, CreatedByUserId, RestoredFromNo) VALUES ({materialId}, {nextRevision}, CONVERT(nvarchar(36), NEWID()), {actorId}, {revisionNo})", cancellationToken);
        await SaveRevisionValuesAsync(materialId, nextRevision, snapshot.ToDictionary(pair => pair.Key, pair => (object?)pair.Value), cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return nextVersion;
    }

    // SaveUpdateDraftAsync — сохраняет черновик выпуска.
    // Вход: actorId — инициатор изменения; publicId — внешний ключ ресурса; expectedVersion — версия для обнаружения конфликта правок; title — заголовок материала; summary — краткое содержание; coverMediaId — ключ для поиска coverMedia; versionLabel — версию записи Label; releaseDate — Release Date; sections — разделы обновления; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: (string Id, long EditVersion).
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
        var revisionValues = new Dictionary<string, object?>
        {
            ["title"] = title, ["summary"] = summary, ["version"] = versionLabel,
            ["releaseDate"] = releaseDate?.ToString("yyyy-MM-dd"), ["coverMediaId"] = coverMediaId
        };
        foreach (var section in sections) revisionValues[$"sections.{section.Key}"] = section.Value;
        await SaveRevisionValuesAsync(materialId, revisionNo, revisionValues, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return (id, version);
    }

    // GetCmsUpdateAsync — получает выпуск в CMS.
    // Вход: publicId — внешний ключ ресурса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: object? или null при отсутствии данных.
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
            id = row.Id, title = row.PublishedTitle, summary = row.PublishedSummary, version = row.PublishedVersion,
            releaseDate = row.PublishedReleaseDate,
            coverUrl = row.PublishedCoverId is null ? null : $"/api/images/{Uri.EscapeDataString(row.PublishedCoverId)}",
            sections = publishedSections, commentsEnabled = row.CommentsEnabled,
            publishedAt = row.PublishedAt is null ? (DateTimeOffset?)null : new DateTimeOffset(DateTime.SpecifyKind(row.PublishedAt.Value, DateTimeKind.Utc))
        };
        return new { row.Id, row.Status, draft, published, scheduledAt = (DateTimeOffset?)null,
            row.EditVersion, row.CommentsEnabled };
    }

    // ListCmsUpdatesAsync — выбирает список выпуски в CMS.
    // Вход: status — состояние или код ответа; page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: object[].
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

    // PublishUpdateAsync — публикует версию игры.
    // Вход: publicId — внешний ключ ресурса; actorId — инициатор изменения; expectedVersion — версия для обнаружения конфликта правок; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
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
            UPDATE target SET Title = source.Title, Summary = source.Summary, CoverMediaId = source.CoverMediaId,
                SavedAtUtc = SYSUTCDATETIME()
            FROM content.MaterialContent AS target
            INNER JOIN content.MaterialContent AS source ON source.MaterialId = target.MaterialId AND source.Slot = 'D'
            WHERE target.MaterialId = {materialId} AND target.Slot = 'P';
            IF @@ROWCOUNT = 0 INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId)
                SELECT MaterialId, 'P', Title, Summary, CoverMediaId FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D';
            UPDATE target SET VersionLabel = source.VersionLabel, ReleaseDate = source.ReleaseDate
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
            DELETE FROM content.PublicationSchedule WHERE MaterialId = {materialId};
            DELETE FROM content.UpdateSection WHERE MaterialId = {materialId} AND Slot = 'D';
            DELETE FROM content.UpdateContent WHERE MaterialId = {materialId} AND Slot = 'D';
            DELETE FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D';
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

    // ScheduleMaterialAsync — проверяет срок и сохраняет отложенный выпуск редакции.
    // Вход: kind — разновидность объекта; publicId — внешний ключ ресурса; actorId — инициатор изменения; expectedVersion — версия для обнаружения конфликта правок; scheduledAt — момент публикации; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
    public async Task<long> ScheduleMaterialAsync(string kind, string publicId, long actorId, long expectedVersion,
        DateTimeOffset scheduledAt, CancellationToken cancellationToken)
    {
        if (scheduledAt > DateTimeOffset.UtcNow.AddDays(3650)) throw new FeatureStoreException(422, "scheduled_at_too_far");
        if (scheduledAt <= DateTimeOffset.UtcNow) throw new FeatureStoreException(422, "scheduled_at_must_be_future");
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var materialId = await database.Database.SqlQuery<long>($"SELECT MaterialId AS Value FROM content.Material WITH (UPDLOCK, HOLDLOCK) WHERE Kind = {kind} AND PublicId = {publicId}").SingleOrDefaultAsync(cancellationToken);
        if (materialId == 0) throw new FeatureStoreException(404, "material_not_found");
        var current = await database.Database.SqlQuery<MaterialStateRow>($"SELECT [Status] AS Status, EditVersion FROM content.Material WHERE MaterialId = {materialId}").SingleAsync(cancellationToken);
        if (current.EditVersion != expectedVersion) throw new FeatureStoreException(412, "edit_version_stale");
        if (current.Status is "trashed" or "scheduled") throw new FeatureStoreException(409, "invalid_material_state");
        var complete = kind == "news"
            ? await database.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D' AND NULLIF(TRIM(Title), '') IS NOT NULL AND NULLIF(TRIM(Summary), '') IS NOT NULL) AND EXISTS (SELECT 1 FROM content.NewsContent WHERE MaterialId = {materialId} AND Slot = 'D' AND NULLIF(TRIM(BodyMarkdown), '') IS NOT NULL) THEN 1 ELSE 0 END AS bit) AS Value").SingleAsync(cancellationToken)
            : await database.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D' AND NULLIF(TRIM(Title), '') IS NOT NULL AND NULLIF(TRIM(Summary), '') IS NOT NULL) AND EXISTS (SELECT 1 FROM content.UpdateContent WHERE MaterialId = {materialId} AND Slot = 'D' AND NULLIF(TRIM(VersionLabel), '') IS NOT NULL) AND EXISTS (SELECT 1 FROM content.UpdateSection WHERE MaterialId = {materialId} AND Slot = 'D') THEN 1 ELSE 0 END AS bit) AS Value").SingleAsync(cancellationToken);
        if (!complete) throw new FeatureStoreException(422, "draft_incomplete");
        var next = expectedVersion + 1;
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.Material SET [Status] = 'scheduled', EditVersion = {next} WHERE MaterialId = {materialId};
            DELETE FROM content.PublicationSchedule WHERE MaterialId = {materialId};
            INSERT content.PublicationSchedule (MaterialId, RunAtUtc, ExpectedEditVersion, RequestedByUserId, NextAttemptAtUtc)
              VALUES ({materialId}, {scheduledAt.UtcDateTime}, {next}, {actorId}, {scheduledAt.UtcDateTime});
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return next;
    }

    // ProcessScheduledPublicationsAsync — обрабатывает публикации с наступившим сроком выпуска.
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task ProcessScheduledPublicationsAsync(CancellationToken cancellationToken)
    {
        var due = await database.Database.SqlQuery<ScheduledMaterialRow>($"""
            SELECT TOP (20) material.Kind, material.PublicId, schedule.ExpectedEditVersion, schedule.RequestedByUserId
            FROM content.PublicationSchedule AS schedule WITH (READPAST, ROWLOCK)
            INNER JOIN content.Material AS material ON material.MaterialId = schedule.MaterialId
            WHERE schedule.RunAtUtc <= SYSUTCDATETIME() AND schedule.NextAttemptAtUtc <= SYSUTCDATETIME()
              AND material.[Status] = 'scheduled' AND material.EditVersion = schedule.ExpectedEditVersion
            ORDER BY schedule.RunAtUtc
            """).ToArrayAsync(cancellationToken);
        foreach (var item in due)
        {
            try
            {
                if (item.Kind == "news") await PublishNewsAsync(item.PublicId, item.RequestedByUserId, item.ExpectedEditVersion, cancellationToken);
                else await PublishUpdateAsync(item.PublicId, item.RequestedByUserId, item.ExpectedEditVersion, cancellationToken);
            }
            catch (FeatureStoreException error)
            {
                await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE schedule SET Attempts = Attempts + 1, NextAttemptAtUtc = DATEADD(minute, 1, SYSUTCDATETIME()), LastErrorCode = {error.Message} FROM content.PublicationSchedule schedule INNER JOIN content.Material material ON material.MaterialId = schedule.MaterialId WHERE material.PublicId = {item.PublicId} AND material.Kind = {item.Kind}", cancellationToken);
            }
        }
    }

    // ChangeMaterialStateAsync — изменяет состояние публикации.
    // Вход: kind — разновидность объекта; publicId — внешний ключ ресурса; expectedVersion — версия для обнаружения конфликта правок; action — выбранное действие; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
    public async Task<long> ChangeMaterialStateAsync(string kind, string publicId, long expectedVersion, string action,
        CancellationToken cancellationToken)
    {
        if (kind is not ("news" or "update") || action is not ("trash" or "restore" or "unpublish" or "unschedule" or "discard"))
            throw new ArgumentOutOfRangeException(nameof(action));
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var materialId = await database.Database.SqlQuery<long>($"SELECT MaterialId AS Value FROM content.Material WITH (UPDLOCK, HOLDLOCK) WHERE Kind = {kind} AND PublicId = {publicId}")
            .SingleOrDefaultAsync(cancellationToken);
        if (materialId == 0) throw new FeatureStoreException(404, "material_not_found");
        var state = await database.Database.SqlQuery<MaterialStateRow>($"SELECT [Status] AS Status, EditVersion FROM content.Material WHERE MaterialId = {materialId}")
            .SingleAsync(cancellationToken);
        if (state.EditVersion != expectedVersion) throw new FeatureStoreException(412, "edit_version_stale");
        var next = state.EditVersion + 1;
        switch (action)
        {
            case "trash":
                if (state.Status == "trashed") throw new FeatureStoreException(409, "already_trashed");
                await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE content.Material SET [Status] = 'trashed', EditVersion = {next} WHERE MaterialId = {materialId}", cancellationToken);
                await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM content.PublicationSchedule WHERE MaterialId = {materialId}", cancellationToken);
                break;
            case "restore":
                if (state.Status != "trashed") throw new FeatureStoreException(409, "not_trashed");
                await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE content.Material SET [Status] = CASE WHEN EXISTS (SELECT 1 FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'P') THEN 'unpublished' ELSE 'draft' END, EditVersion = {next} WHERE MaterialId = {materialId}", cancellationToken);
                break;
            case "unpublish":
                if (state.Status != "published") throw new FeatureStoreException(409, "not_published");
                await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE content.Material SET [Status] = 'unpublished', EditVersion = {next} WHERE MaterialId = {materialId}", cancellationToken);
                break;
            case "unschedule":
                if (state.Status != "scheduled") throw new FeatureStoreException(409, "not_scheduled");
                await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM content.PublicationSchedule WHERE MaterialId = {materialId}; UPDATE content.Material SET [Status] = 'draft', EditVersion = {next} WHERE MaterialId = {materialId};", cancellationToken);
                break;
            case "discard":
                if (state.Status is "published" or "scheduled" or "trashed") throw new FeatureStoreException(409, "draft_cannot_be_discarded");
                if (kind == "news") await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM content.NewsContent WHERE MaterialId = {materialId} AND Slot = 'D'", cancellationToken);
                else
                {
                    await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM content.UpdateSection WHERE MaterialId = {materialId} AND Slot = 'D'", cancellationToken);
                    await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM content.UpdateContent WHERE MaterialId = {materialId} AND Slot = 'D'", cancellationToken);
                }
                await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM content.InlineMedia WHERE MaterialId = {materialId} AND Slot = 'D'", cancellationToken);
                await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM content.MaterialContent WHERE MaterialId = {materialId} AND Slot = 'D'; UPDATE content.Material SET EditVersion = {next} WHERE MaterialId = {materialId};", cancellationToken);
                break;
        }
        await transaction.CommitAsync(cancellationToken);
        return next;
    }

    // SetCommentsEnabledAsync — открывает или закрывает обсуждение материала.
    // Вход: kind — разновидность объекта; publicId — внешний ключ ресурса; expectedVersion — версия для обнаружения конфликта правок; enabled — признак включения; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
    public async Task<long> SetCommentsEnabledAsync(string kind, string publicId, long expectedVersion, bool enabled,
        CancellationToken cancellationToken)
    {
        var result = await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE content.Material SET CommentsEnabled = {enabled}, EditVersion = EditVersion + 1
            WHERE Kind = {kind} AND PublicId = {publicId} AND EditVersion = {expectedVersion} AND [Status] <> 'trashed';
            """, cancellationToken);
        if (result == 0)
        {
            var exists = await database.Database.SqlQuery<long>($"SELECT MaterialId AS Value FROM content.Material WHERE Kind = {kind} AND PublicId = {publicId}").SingleOrDefaultAsync(cancellationToken);
            if (exists == 0) throw new FeatureStoreException(404, "material_not_found");
            throw new FeatureStoreException(412, "edit_version_stale");
        }
        return expectedVersion + 1;
    }

    // PermanentlyDeleteMaterialAsync — окончательно удаляет материал из хранилища.
    // Вход: kind — разновидность объекта; publicId — внешний ключ ресурса; expectedVersion — версия для обнаружения конфликта правок; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task PermanentlyDeleteMaterialAsync(string kind, string publicId, long expectedVersion, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var materialId = await database.Database.SqlQuery<long>($"SELECT MaterialId AS Value FROM content.Material WITH (UPDLOCK, HOLDLOCK) WHERE Kind = {kind} AND PublicId = {publicId}").SingleOrDefaultAsync(cancellationToken);
        if (materialId == 0) throw new FeatureStoreException(404, "material_not_found");
        var row = await database.Database.SqlQuery<MaterialStateRow>($"SELECT [Status] AS Status, EditVersion FROM content.Material WHERE MaterialId = {materialId}").SingleAsync(cancellationToken);
        if (row.EditVersion != expectedVersion) throw new FeatureStoreException(412, "edit_version_stale");
        if (row.Status != "trashed") throw new FeatureStoreException(409, "material_must_be_trashed");
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE visibility FROM social.CommentVisibility AS visibility INNER JOIN social.Comment AS comment ON comment.CommentId = visibility.CommentId WHERE comment.MaterialId = {materialId};
            WHILE EXISTS (SELECT 1 FROM social.Comment WHERE MaterialId = {materialId})
            BEGIN
                DELETE target FROM social.Comment AS target
                WHERE target.MaterialId = {materialId}
                  AND NOT EXISTS (SELECT 1 FROM social.Comment AS child WHERE child.RootId = target.CommentId OR child.ReplyToCommentId = target.CommentId);
                IF @@ROWCOUNT = 0 THROW 51099, 'Comment thread references are inconsistent.', 1;
            END;
            DELETE FROM social.NewsReaction WHERE NewsId = {materialId};
            DELETE FROM content.PublicationSchedule WHERE MaterialId = {materialId};
            DELETE FROM content.DraftRestoreSource WHERE MaterialId = {materialId};
            DELETE FROM content.RevisionMedia WHERE MaterialId = {materialId};
            DELETE FROM content.RevisionChange WHERE MaterialId = {materialId};
            DELETE FROM content.Revision WHERE MaterialId = {materialId};
            DELETE FROM content.InlineMedia WHERE MaterialId = {materialId};
            DELETE FROM content.UpdateSection WHERE MaterialId = {materialId};
            DELETE FROM content.NewsContent WHERE MaterialId = {materialId};
            DELETE FROM content.UpdateContent WHERE MaterialId = {materialId};
            DELETE FROM content.MaterialContent WHERE MaterialId = {materialId};
            DELETE FROM content.News WHERE MaterialId = {materialId};
            DELETE FROM content.Material WHERE MaterialId = {materialId};
            """, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    // GetCommentsAsync — загружает ветвь обсуждения с учётом видимости сообщений.
    // Вход: materialKind — материал Kind; materialPublicId — ключ для поиска materialPublic; rootPublicId — ключ для поиска rootPublic; page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureComment[].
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
                       (SELECT COUNT_BIG(*) FROM social.Comment AS child WHERE child.RootId = comment.CommentId AND child.RemovedAtUtc IS NULL) AS RepliesCount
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

    // GetCommentMaterialAsync — получает комментарий материал.
    // Вход: rootPublicId — ключ для поиска rootPublic; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: (string Kind, string PublicId)? или null при отсутствии данных.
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

    // GetReactionTypesAsync — получает доступные виды реакций.
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureReactionType[].
    public async Task<FeatureReactionType[]> GetReactionTypesAsync(CancellationToken cancellationToken)
    {
        var rows = await database.Database.SqlQuery<ReactionTypeRow>($"""
            SELECT Code AS Id, Label, IconKey FROM social.ReactionType WHERE IsActive = 1 ORDER BY SortOrder
            """).ToArrayAsync(cancellationToken);
        return rows.Select(row => new FeatureReactionType(row.Id, row.Label, row.IconKey)).ToArray();
    }

    // CreateCommentAsync — создаёт комментарий.
    // Вход: materialKind — материал Kind; materialPublicId — ключ для поиска materialPublic; userId — ключ пользователя; text — обрабатываемый текст; rootPublicId — ключ для поиска rootPublic; replyPublicId — ключ для поиска replyPublic; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureComment.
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

    // GetCommentByIdAsync — получает комментарий по ключу.
    // Вход: publicId — внешний ключ ресурса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureComment? или null при отсутствии данных.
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
                   (SELECT COUNT_BIG(*) FROM social.Comment AS child WHERE child.RootId = COALESCE(comment.RootId, comment.CommentId) AND child.RemovedAtUtc IS NULL) AS RepliesCount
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

    // IsPublishedMaterialAsync — проверяет наличие материала в публичной выдаче.
    // Вход: kind — разновидность объекта; publicId — внешний ключ ресурса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
    public async Task<bool> IsPublishedMaterialAsync(string kind, string publicId, CancellationToken cancellationToken) =>
        await database.Database.SqlQuery<bool>($"""
            SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM content.Material
            WHERE Kind = {kind} AND PublicId = {publicId} AND [Status] = 'published'
                AND FirstPublishedAtUtc <= SYSUTCDATETIME()) THEN 1 ELSE 0 END AS bit) AS Value
            """).SingleAsync(cancellationToken);

    // GetReactionCountsAsync — получает число реакций по видам.
    // Вход: newsPublicId — ключ для поиска newsPublic; userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureReactionCounts? или null при отсутствии данных.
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

    // SetReactionAsync — сохраняет выбор пользователя для новости.
    // Вход: newsPublicId — ключ для поиска newsPublic; userId — ключ пользователя; typeId — ключ для поиска type; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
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

    // RemoveReactionAsync — снимает реакцию пользователя с новости.
    // Вход: newsPublicId — ключ для поиска newsPublic; userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public Task RemoveReactionAsync(string newsPublicId, long userId, CancellationToken cancellationToken) =>
        database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE reaction FROM social.NewsReaction AS reaction
            INNER JOIN content.Material AS material ON material.MaterialId = reaction.NewsId
            WHERE material.PublicId = {newsPublicId} AND material.Kind = 'news' AND material.[Status] = 'published'
              AND material.FirstPublishedAtUtc <= SYSUTCDATETIME() AND reaction.UserId = {userId}
            """, cancellationToken);

    // DeleteOwnCommentAsync — удаляет собственное сообщение.
    // Вход: publicId — внешний ключ ресурса; userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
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

    // EditOwnCommentAsync — изменяет собственное сообщение.
    // Вход: publicId — внешний ключ ресурса; userId — ключ пользователя; text — обрабатываемый текст; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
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

    // GetModerationCommentsAsync — получает сообщения для модерации.
    // Вход: status — состояние или код ответа; page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureModerationComment[].
    public async Task<FeatureModerationComment[]> GetModerationCommentsAsync(string status, int page, int pageSize,
        CancellationToken cancellationToken)
    {
        var rows = await database.Database.SqlQuery<ModerationCommentRow>($"""
            SELECT comment.PublicId AS Id,
                   CASE WHEN visibility.CommentId IS NOT NULL THEN 'hidden'
                        WHEN comment.RemovedAtUtc IS NOT NULL THEN 'author_removed'
                        ELSE 'visible' END AS ModerationStatus,
                   visibility.HiddenAtUtc AS HiddenAt
            FROM social.Comment AS comment
            INNER JOIN content.Material AS material ON material.MaterialId = comment.MaterialId
            LEFT JOIN social.CommentVisibility AS visibility ON visibility.CommentId = comment.CommentId
            WHERE material.[Status] = 'published' AND material.FirstPublishedAtUtc <= SYSUTCDATETIME()
              AND ({status} = 'all'
                OR ({status} = 'hidden' AND (visibility.CommentId IS NOT NULL OR comment.RemovedAtUtc IS NOT NULL))
                OR ({status} = 'visible' AND visibility.CommentId IS NULL AND comment.RemovedAtUtc IS NULL))
            ORDER BY comment.CreatedAtUtc DESC, comment.CommentId DESC
            OFFSET {(page - 1L) * pageSize} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
            """).ToArrayAsync(cancellationToken);
        var result = new List<FeatureModerationComment>(rows.Length);
        foreach (var row in rows)
        {
            var comment = await GetCommentByIdAsync(row.Id, cancellationToken);
            if (comment is not null)
            {
                var hiddenAt = row.HiddenAt is null
                    ? (DateTimeOffset?)null
                    : new DateTimeOffset(DateTime.SpecifyKind(row.HiddenAt.Value, DateTimeKind.Utc));
                result.Add(new FeatureModerationComment(comment, row.ModerationStatus, hiddenAt, null));
            }
        }
        return result.ToArray();
    }

    // SetCommentHiddenAsync — изменяет видимость сообщения в обсуждении.
    // Вход: commentPublicId — ключ для поиска commentPublic; moderatorId — ключ для поиска moderator; hidden — Hidden; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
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

    // ListCommentBansAsync — выбирает список запреты на комментирование.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureCommentBan[].
    public async Task<FeatureCommentBan[]> ListCommentBansAsync(int page, int pageSize, CancellationToken cancellationToken)
    {
        return await database.Database.SqlQuery<FeatureCommentBan>($"""
            SELECT accountRow.PublicId AS UserId, COALESCE(profile.DisplayName, N'') AS DisplayName,
                   restriction.RestrictedAtUtc AS RestrictedAt, restriction.ExpiresAtUtc AS ExpiresAt,
                   restriction.Reason, moderator.PublicId AS RestrictedBy
            FROM social.CommentRestriction AS restriction
            INNER JOIN [account].UserAccount AS accountRow ON accountRow.UserId = restriction.UserId
            LEFT JOIN [account].UserProfile AS profile ON profile.UserId = accountRow.UserId
            INNER JOIN [account].UserAccount AS moderator ON moderator.UserId = restriction.RestrictedById
            WHERE restriction.ExpiresAtUtc IS NULL OR restriction.ExpiresAtUtc > SYSUTCDATETIME()
            ORDER BY restriction.RestrictedAtUtc DESC, restriction.UserId DESC
            OFFSET {(page - 1L) * pageSize} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
            """).ToArrayAsync(cancellationToken);
    }

    // SetCommentBanAsync — ограничивает право пользователя писать комментарии.
    // Вход: targetPublicId — ключ для поиска targetPublic; moderatorId — ключ для поиска moderator; expiresAt — момент окончания ограничения; reason — обоснование действия; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
    public async Task<bool> SetCommentBanAsync(string targetPublicId, long moderatorId, DateTimeOffset? expiresAt,
        string? reason, CancellationToken cancellationToken)
    {
        var targetId = await database.Database.SqlQuery<long>($"SELECT UserId AS Value FROM [account].UserAccount WHERE PublicId = {targetPublicId} AND [Status] = 'active'")
            .SingleOrDefaultAsync(cancellationToken);
        if (targetId == 0) return false;
        if (targetId == moderatorId) throw new FeatureStoreException(409, "cannot_ban_self");
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE social.CommentRestriction SET RestrictedById = {moderatorId}, RestrictedAtUtc = SYSUTCDATETIME(),
                ExpiresAtUtc = {expiresAt}, Reason = {reason}
            WHERE UserId = {targetId};
            IF @@ROWCOUNT = 0 INSERT social.CommentRestriction (UserId, RestrictedById, ExpiresAtUtc, Reason)
                VALUES ({targetId}, {moderatorId}, {expiresAt}, {reason});
            """, cancellationToken);
        return true;
    }

    // RemoveCommentBanAsync — снимает ограничение на комментирование.
    // Вход: targetPublicId — ключ для поиска targetPublic; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
    public async Task<bool> RemoveCommentBanAsync(string targetPublicId, CancellationToken cancellationToken)
    {
        return await database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE restriction FROM social.CommentRestriction AS restriction
            INNER JOIN [account].UserAccount AS accountRow ON accountRow.UserId = restriction.UserId
            WHERE accountRow.PublicId = {targetPublicId};
            """, cancellationToken) > 0;
    }

    // GetCommentRestrictionAsync — находит действующий запрет на комментирование.
    // Вход: publicId — внешний ключ ресурса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: (string Restriction, DateTimeOffset? EndsAt) или null при отсутствии данных.
    public async Task<(string Restriction, DateTimeOffset? EndsAt)> GetCommentRestrictionAsync(string publicId,
        CancellationToken cancellationToken)
    {
        var row = await database.Database.SqlQuery<CommentRestrictionRow>($"""
            SELECT CASE WHEN restriction.ExpiresAtUtc IS NULL THEN 'permanent' ELSE 'temporary' END AS Restriction,
                   restriction.ExpiresAtUtc AS EndsAt
            FROM social.CommentRestriction AS restriction INNER JOIN [account].UserAccount AS accountRow ON accountRow.UserId = restriction.UserId
            WHERE accountRow.PublicId = {publicId} AND (restriction.ExpiresAtUtc IS NULL OR restriction.ExpiresAtUtc > SYSUTCDATETIME())
            """).SingleOrDefaultAsync(cancellationToken);
        return row is null ? ("none", null) : (row.Restriction, row.EndsAt is null ? null : new DateTimeOffset(DateTime.SpecifyKind(row.EndsAt.Value, DateTimeKind.Utc)));
    }

    // SyncRoleIfPresentAsync — согласует локальную роль с ролью внешней учётной записи.
    // Вход: issuer — поставщик удостоверения; subject — идентификатор у поставщика входа; role — назначаемая роль; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public Task SyncRoleIfPresentAsync(string issuer, string subject, string role, CancellationToken cancellationToken) =>
        database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE target SET RoleCode = {role}
            FROM [account].UserAccount AS target INNER JOIN [account].IdentityProvider AS provider ON provider.ProviderId = target.ProviderId
            WHERE provider.Issuer = {issuer} AND target.Subject = {subject} AND target.[Status] = 'active';
            """, cancellationToken);

    // GetAuthRoleAsync — определяет уровень доступа учётной записи.
    // Вход: issuer — поставщик удостоверения; subject — идентификатор у поставщика входа; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FeatureAuthRole? или null при отсутствии данных.
    public async Task<FeatureAuthRole?> GetAuthRoleAsync(string issuer, string subject, CancellationToken cancellationToken) =>
        await database.Database.SqlQuery<FeatureAuthRole>($"""
            SELECT accountRow.RoleCode AS Role, accountRow.[Status] AS Status FROM [account].UserAccount AS accountRow
            INNER JOIN [account].IdentityProvider AS provider ON provider.ProviderId = accountRow.ProviderId
            WHERE provider.Issuer = {issuer} AND accountRow.Subject = {subject}
            """).SingleOrDefaultAsync(cancellationToken);

    // GetAccountDisplayNameAsync — читает имя для показа в профиле.
    // Вход: issuer — поставщик удостоверения; subject — идентификатор у поставщика входа; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
    public Task<string?> GetAccountDisplayNameAsync(string issuer, string subject, CancellationToken cancellationToken) =>
        database.Database.SqlQuery<string?>($"""
            SELECT profile.DisplayName AS Value FROM [account].UserAccount AS accountRow
            INNER JOIN [account].IdentityProvider AS provider ON provider.ProviderId = accountRow.ProviderId
            LEFT JOIN [account].UserProfile AS profile ON profile.UserId = accountRow.UserId
            WHERE provider.Issuer = {issuer} AND accountRow.Subject = {subject}
            """).SingleOrDefaultAsync(cancellationToken);

    // ToFeatureComment — формирует представление представление комментария.
    // Вход: row — строка выборки.
    // Результат: FeatureComment.
    private static FeatureComment ToFeatureComment(CommentRow row) => new(row.Id, row.MaterialType, row.MaterialId,
        row.RootId, row.ReplyToCommentId, new FeatureCommentAuthor(row.AuthorId,
            row.AuthorId is null ? "Удалённый пользователь" : row.AuthorName,
            row.AvatarId is null ? null : $"/api/images/{row.AvatarId}", row.AuthorId is null), row.Text,
        new DateTimeOffset(DateTime.SpecifyKind(row.CreatedAt, DateTimeKind.Utc)),
        row.EditedAt is null ? null : new DateTimeOffset(DateTime.SpecifyKind(row.EditedAt.Value, DateTimeKind.Utc)),
        row.IsPlaceholder, row.RepliesCount);

    // ToFeatureCmsNews — собирает данные новости для редактора.
    // Вход: row — строка выборки.
    // Результат: FeatureCmsNews.
    private static FeatureCmsNews ToFeatureCmsNews(CmsNewsRow row) => new(row.Id, row.Status, row.EditVersion,
        row.CommentsEnabled, row.ScheduledAt is null ? null : new DateTimeOffset(DateTime.SpecifyKind(row.ScheduledAt.Value, DateTimeKind.Utc)),
        row.DraftTitle, row.DraftSummary, row.DraftBody, row.DraftCoverId, row.DraftCoverAlt, row.DraftCoverCaption,
        row.PublishedTitle, row.PublishedSummary, row.PublishedBody, row.PublishedCoverId, row.PublishedCoverAlt,
        row.PublishedCoverCaption, row.PublishedAt is null ? null : new DateTimeOffset(DateTime.SpecifyKind(row.PublishedAt.Value, DateTimeKind.Utc)));

    // Запись CommentRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Id, MaterialType, MaterialId, RootId, ReplyToCommentId, AuthorId, AuthorName, AvatarId, Text, CreatedAt, EditedAt, IsPlaceholder, RepliesCount.
    private sealed record CommentRow(string Id, string MaterialType, string MaterialId, string? RootId, string? ReplyToCommentId,
        string? AuthorId, string AuthorName, string? AvatarId, string? Text, DateTime CreatedAt, DateTime? EditedAt,
        bool IsPlaceholder, long RepliesCount);
    // Запись ModerationCommentRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Id, ModerationStatus, HiddenAt.
    private sealed record ModerationCommentRow(string Id, string ModerationStatus, DateTime? HiddenAt);
    // Запись CommentParentRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: RootId, ReplyId.
    private sealed record CommentParentRow(long RootId, long ReplyId);
    // Запись CommentMaterialRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Kind, PublicId.
    private sealed record CommentMaterialRow(string Kind, string PublicId);
    // Запись ReactionTypeRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Id, Label, IconKey.
    private sealed record ReactionTypeRow(string Id, string Label, string IconKey);
    // Запись MaterialStateRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Status, EditVersion.
    private sealed record MaterialStateRow(string Status, long EditVersion);
    // Запись ScheduledMaterialRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Kind, PublicId, ExpectedEditVersion, RequestedByUserId.
    private sealed record ScheduledMaterialRow(string Kind, string PublicId, long ExpectedEditVersion, long RequestedByUserId);
    // Запись RevisionSummaryRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Id, RevisionNo, CreatedAt, ChangedBy, IsRestore.
    private sealed record RevisionSummaryRow(string Id, int RevisionNo, DateTime CreatedAt, string ChangedBy, bool IsRestore);
    // Запись RevisionValueRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: FieldPath, AfterValue.
    private sealed record RevisionValueRow(string FieldPath, string? AfterValue);
    // Запись RevisionPairRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Id, RevisionNo.
    private sealed record RevisionPairRow(string Id, int RevisionNo);
    // Запись CommentRestrictionRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Restriction, EndsAt.
    private sealed record CommentRestrictionRow(string Restriction, DateTime? EndsAt);
    // Запись CmsNewsRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Id, Status, EditVersion, CommentsEnabled, ScheduledAt, DraftTitle, DraftSummary, DraftCoverId, DraftBody, DraftCoverAlt, DraftCoverCaption, PublishedTitle, PublishedSummary, PublishedCoverId, PublishedBody, PublishedCoverAlt, PublishedCoverCaption, PublishedAt.
    private sealed record CmsNewsRow(string Id, string Status, long EditVersion, bool CommentsEnabled, DateTime? ScheduledAt,
        string? DraftTitle, string? DraftSummary, string? DraftCoverId, string? DraftBody, string? DraftCoverAlt, string? DraftCoverCaption,
        string? PublishedTitle, string? PublishedSummary, string? PublishedCoverId, string? PublishedBody,
        string? PublishedCoverAlt, string? PublishedCoverCaption, DateTime? PublishedAt);
    // Запись MediaRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Id, FileName, MimeType, SizeBytes, CreatedAt, UsageCount, StorageKey.
    private sealed record MediaRow(string Id, string FileName, string MimeType, int SizeBytes, DateTime CreatedAt, long UsageCount, string StorageKey);
    // Запись MediaDeleteRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: AssetId, StorageKey.
    private sealed record MediaDeleteRow(long AssetId, string StorageKey);
    // Запись MediaReferenceRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Kind, ResourceId, Scope, Title.
    private sealed record MediaReferenceRow(string Kind, string ResourceId, string Scope, string Title);
    // Запись CmsUpdateRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: MaterialId, Id, Status, EditVersion, CommentsEnabled, DraftTitle, DraftSummary, DraftCoverId, DraftVersion, DraftReleaseDate, PublishedTitle, PublishedSummary, PublishedCoverId, PublishedVersion, PublishedReleaseDate, PublishedAt.
    private sealed record CmsUpdateRow(long MaterialId, string Id, string Status, long EditVersion, bool CommentsEnabled,
        string? DraftTitle, string? DraftSummary, string? DraftCoverId, string? DraftVersion, DateOnly? DraftReleaseDate,
        string? PublishedTitle, string? PublishedSummary, string? PublishedCoverId, string? PublishedVersion,
        DateOnly? PublishedReleaseDate, DateTime? PublishedAt);
    // Запись CmsSectionRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Slot, Code, BodyMarkdown.
    private sealed record CmsSectionRow(string Slot, string Code, string BodyMarkdown);
    // Запись ReactionCountRow — строка результата SQL (SqlWebsiteFeatures).
    // Поля: Id, Label, IconKey, Count, IsMine.
    private sealed record ReactionCountRow(string Id, string Label, string IconKey, long Count, bool IsMine);
}

// Запись FeatureCommentAuthor — данные для обмена (SqlWebsiteFeatures).
// Поля: Id, DisplayName, AvatarUrl, Deleted.
public sealed record FeatureCommentAuthor(string? Id, string DisplayName, string? AvatarUrl, bool Deleted);
// Запись FeatureComment — данные для обмена (SqlWebsiteFeatures).
// Поля: Id, MaterialType, MaterialId, RootId, ReplyToCommentId, Author, Text, CreatedAt, EditedAt, IsPlaceholder, RepliesCount.
public sealed record FeatureComment(string Id, string MaterialType, string MaterialId, string? RootId, string? ReplyToCommentId,
    FeatureCommentAuthor Author, string? Text, DateTimeOffset CreatedAt, DateTimeOffset? EditedAt, bool IsPlaceholder, long RepliesCount);
// Запись FeatureModerationComment — данные для обмена (SqlWebsiteFeatures).
// Поля: Comment, ModerationStatus, HiddenAt, HiddenReason.
public sealed record FeatureModerationComment(FeatureComment Comment, string ModerationStatus,
    DateTimeOffset? HiddenAt, string? HiddenReason);
// Запись FeatureReactionType — данные для обмена (SqlWebsiteFeatures).
// Поля: Id, Label, IconKey.
public sealed record FeatureReactionType(string Id, string Label, string IconKey);
// Запись FeatureReactionCount — данные для обмена (SqlWebsiteFeatures).
// Поля: Id, Label, IconKey, Count, IsMine.
public sealed record FeatureReactionCount(string Id, string Label, string IconKey, long Count, bool IsMine);
// Запись FeatureReactionCounts — данные для обмена (SqlWebsiteFeatures).
// Поля: Types, Items.
public sealed record FeatureReactionCounts(FeatureReactionType[] Types, FeatureReactionCount[] Items);
// Запись FeatureMedia — данные для обмена (SqlWebsiteFeatures).
// Поля: Id, OriginalFileName, MimeType, SizeBytes, Url.
public sealed record FeatureMedia(string Id, string OriginalFileName, string MimeType, int SizeBytes, string Url);
// Запись FeatureMediaRecord — данные для обмена (SqlWebsiteFeatures).
// Поля: Id, FileName, MimeType, SizeBytes, CreatedAt, UsageCount, StorageKey.
public sealed record FeatureMediaRecord(string Id, string FileName, string MimeType, int SizeBytes, DateTime CreatedAt,
    long UsageCount, string StorageKey);
// Запись FeatureMediaReference — данные для обмена (SqlWebsiteFeatures).
// Поля: Kind, ResourceId, Scope, Title.
public sealed record FeatureMediaReference(string Kind, string ResourceId, string Scope, string Title);
// Запись FeatureCommentBan — данные для обмена (SqlWebsiteFeatures).
// Поля: UserId, DisplayName, RestrictedAt, ExpiresAt, Reason, RestrictedBy.
public sealed record FeatureCommentBan(string UserId, string DisplayName, DateTime RestrictedAt,
    DateTimeOffset? ExpiresAt, string? Reason, string RestrictedBy);
// Запись FeatureAuthRole — данные для обмена (SqlWebsiteFeatures).
// Поля: Role, Status.
public sealed record FeatureAuthRole(string Role, string Status);
// Запись FeatureCmsNews — данные для обмена (SqlWebsiteFeatures).
// Поля: Id, Status, EditVersion, CommentsEnabled, ScheduledAt, DraftTitle, DraftSummary, DraftBody, DraftCoverId, DraftCoverAlt, DraftCoverCaption, PublishedTitle, PublishedSummary, PublishedBody, PublishedCoverId, PublishedCoverAlt, PublishedCoverCaption, PublishedAt.
public sealed record FeatureCmsNews(string Id, string Status, long EditVersion, bool CommentsEnabled, DateTimeOffset? ScheduledAt,
    string? DraftTitle, string? DraftSummary, string? DraftBody, string? DraftCoverId, string? DraftCoverAlt, string? DraftCoverCaption,
    string? PublishedTitle, string? PublishedSummary, string? PublishedBody, string? PublishedCoverId, string? PublishedCoverAlt,
    string? PublishedCoverCaption, DateTimeOffset? PublishedAt);
// Класс FeatureStoreException — представление данных Feature Store Exception.
// Зависимости: statusCode — код ответа HTTP; code — код операции или подтверждения.
public sealed class FeatureStoreException(int statusCode, string code) : Exception(code)
{
    public int StatusCode { get; } = statusCode;
}
