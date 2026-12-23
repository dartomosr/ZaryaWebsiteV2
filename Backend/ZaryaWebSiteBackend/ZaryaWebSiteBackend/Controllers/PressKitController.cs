// Модуль PressKitController.cs — материалы для прессы.
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.IO.Compression;
using ZaryaWebSite.StorageProvider;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс PressKitController — материалы для прессы.
// Зависимости: antiforgery — проверка защитного токена; services — получение зависимостей приложения; configuration — настройки приложения.
[ApiController]
public sealed class PressKitController(IAntiforgery antiforgery, IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly PublicationDbContext? database = services.GetService<PublicationDbContext>();

    // Public — выдаёт опубликованную версию ресурса (GET api/presskit).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/presskit")]
    public async Task<IActionResult> Public(CancellationToken cancellationToken)
    {
        if (database is null) return Unavailable();
        var content = await GetContent("P", cancellationToken);
        if (content is null) return NotFound();
        var archive = await CurrentArchive(cancellationToken);
        return Ok(new { content = content.Value.Data, media = content.Value.Media,
            zipUrl = archive is null ? null : $"/api/presskit/archive/{archive.Value.Id}" });
    }

    // DownloadArchive — скачивает архив (GET api/presskit/archive/{snapshotId}).
    // Вход: snapshotId — ключ для поиска snapshot; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/presskit/archive/{snapshotId}")]
    public async Task<IActionResult> DownloadArchive(string snapshotId, CancellationToken cancellationToken)
    {
        if (database is null) return Unavailable();
        if (snapshotId.Length is < 1 or > 128) return BadRequest(new { code = "invalid_snapshot_id" });
        var archive = await database.Database.SqlQuery<ArchiveRow>($"""
            SELECT StorageKey, SizeBytes, Sha256 FROM site.PressKitArchive WHERE PublicId = {snapshotId}
            """).SingleOrDefaultAsync(cancellationToken);
        if (archive is null) return NotFound();
        try
        {
            var path = ResolveStoragePath(archive.StorageKey);
            if (!System.IO.File.Exists(path)) return NotFound();
            Response.Headers.CacheControl = "public, max-age=31536000, immutable";
            Response.Headers.ETag = $"\"{Convert.ToHexString(archive.Sha256).ToLowerInvariant()}\"";
            return PhysicalFile(path, "application/zip", "Zarya-PressKit.zip", enableRangeProcessing: true);
        }
        catch (InvalidOperationException) { return StatusCode(500, new { code = "archive_storage_key_invalid" }); }
    }

    // PreviewArchiveManifest — формирует список файлов до сборки архива (GET api/cms/presskit/archive/preview-manifest).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/presskit/archive/preview-manifest")]
    public async Task<IActionResult> PreviewArchiveManifest(CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (database is null) return Unavailable();
        var rid = await ResourceId(cancellationToken);
        var assets = await GetArchiveAssets(rid, "D", cancellationToken);
        var items = assets.Select(asset => ToManifestItem(asset)).ToArray();
        var links = await database.Database.SqlQuery<string>($"""
            SELECT link.Url AS Value FROM site.PressKitLink AS link
            WHERE link.ResourceId = {rid} AND link.Slot = 'D' ORDER BY link.Position
            """).ToArrayAsync(cancellationToken);
        var warnings = new List<string>();
        if (assets.Any(asset => !System.IO.File.Exists(ResolveStoragePath(asset.StorageKey)))) warnings.Add("one_or_more_media_files_missing");
        Response.Headers.CacheControl = "no-store";
        return Ok(new { items, externalLinks = links, warnings, canBuild = warnings.Count == 0 });
    }

    // Get — получает запрошенную запись (GET api/cms/presskit).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/presskit")]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (database is null) return Unavailable();
        var version = await ResourceVersion(cancellationToken);
        var published = await GetContent("P", cancellationToken);
        var draft = await GetContent("D", cancellationToken);
        Response.Headers.ETag = $"\"{version}\""; Response.Headers.CacheControl = "no-store";
        return Ok(new { published = published?.Data, draft = draft?.Data, editVersion = version });
    }

    // Save — сохраняет внесённые изменения (PUT api/cms/presskit/draft).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPut("api/cms/presskit/draft")]
    public async Task<IActionResult> Save([FromBody] PressKitContent request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (!await IsValidRequestAsync()) return Forbid(); if (database is null) return Unavailable();
        if (!Version(out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        if (!Valid(request)) return UnprocessableEntity(new { code = "invalid_presskit" });
        foreach (var mediaId in new[] { request.LogoMediaId }.Concat(request.ScreenshotMediaIds).Concat(request.ArtMediaIds).Where(id => id is not null))
        {
            var exists = await database.Database.SqlQuery<long>($"SELECT AssetId AS Value FROM media.Asset WHERE PublicId = {mediaId} AND State = 'ready'").SingleOrDefaultAsync(cancellationToken);
            if (exists == 0) return UnprocessableEntity(new { code = "media_not_found" });
        }
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        var rid = await ResourceId(cancellationToken);
        var update = await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE site.Resource SET EditVersion = EditVersion + 1 WHERE ResourceId = {rid} AND EditVersion = {expected}", cancellationToken);
        if (update == 0) return StatusCode(412, new { code = "edit_version_stale" });
        await EnsureSlot(rid, "D", cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM site.PressKitPlatform WHERE ResourceId = {rid} AND Slot = 'D';
            DELETE FROM site.PressKitLink WHERE ResourceId = {rid} AND Slot = 'D';
            DELETE FROM site.PressKitMedia WHERE ResourceId = {rid} AND Slot = 'D';
            DELETE FROM site.PressKit WHERE ResourceId = {rid} AND Slot = 'D';
            INSERT site.PressKit (ResourceId, Slot, GameTitle, ShortDescription, LongDescription, Genre, ReleaseStatus, TrailerUrl, PressEmail)
              VALUES ({rid}, 'D', {request.GameTitle}, {request.ShortDescription}, {request.LongDescription}, {request.Genre}, {request.ReleaseStatus}, {request.TrailerUrl}, {request.PressEmail});
            """, cancellationToken);
        foreach (var (name, index) in request.Platforms.Distinct(StringComparer.OrdinalIgnoreCase).Select((value, index) => (value, index)))
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                IF NOT EXISTS (SELECT 1 FROM site.Platform WHERE [Name] = {name}) INSERT site.Platform ([Name]) VALUES ({name});
                INSERT site.PressKitPlatform (ResourceId, Slot, PlatformId, Position) SELECT {rid}, 'D', PlatformId, {index} FROM site.Platform WHERE [Name] = {name};
                """, cancellationToken);
        foreach (var (id, index) in request.SocialUrls.Select((value, index) => (value, index)))
            await database.Database.ExecuteSqlInterpolatedAsync($"INSERT site.PressKitLink (ResourceId, Slot, Position, Url) VALUES ({rid}, 'D', {index}, {id})", cancellationToken);
        if (request.LogoMediaId is not null) await AddMedia(rid, "logo", 0, request.LogoMediaId, cancellationToken);
        foreach (var (id, index) in request.ScreenshotMediaIds.Select((value, index) => (value, index))) await AddMedia(rid, "screenshot", index, id, cancellationToken);
        foreach (var (id, index) in request.ArtMediaIds.Select((value, index) => (value, index))) await AddMedia(rid, "art", index, id, cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return await Get(cancellationToken);
    }

    // Publish — выпускает подготовленную редакцию (POST api/cms/presskit/publish).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/cms/presskit/publish")]
    public async Task<IActionResult> Publish(CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (!await IsValidRequestAsync()) return Forbid(); if (database is null) return Unavailable();
        if (!Version(out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        var rid = await ResourceId(cancellationToken); var current = await ResourceVersion(cancellationToken);
        if (current != expected) return StatusCode(412, new { code = "edit_version_stale" });
        var draft = await GetContent("D", cancellationToken);
        if (draft is null || !ValidPublished(draft.Value.Data)) return UnprocessableEntity(new { code = "draft_incomplete" });
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        await EnsureSlot(rid, "P", cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM site.PressKitPlatform WHERE ResourceId = {rid} AND Slot = 'P';
            DELETE FROM site.PressKitLink WHERE ResourceId = {rid} AND Slot = 'P';
            DELETE FROM site.PressKitMedia WHERE ResourceId = {rid} AND Slot = 'P';
            DELETE FROM site.PressKit WHERE ResourceId = {rid} AND Slot = 'P';
            """, cancellationToken);
        await CopyRows(rid, cancellationToken);
        string? archivePath = null;
        try
        {
            archivePath = await BuildAndRecordArchive(rid, cancellationToken);
            await tx.CommitAsync(cancellationToken);
        }
        catch
        {
            if (archivePath is not null && System.IO.File.Exists(archivePath)) System.IO.File.Delete(archivePath);
            throw;
        }
        return await Get(cancellationToken);
    }

    // BuildAndRecordArchive — создаёт архив и регистрирует его в базе.
    // Вход: resourceId — ключ для поиска resource; token — маркер подтверждения.
    // Результат: string.
    private async Task<string> BuildAndRecordArchive(long resourceId, CancellationToken token)
    {
        var assets = await GetArchiveAssets(resourceId, "P", token);
        var items = assets.Select(ToManifestItem).ToArray();
        var root = configuration["ImageStorage:Path"];
        if (string.IsNullOrWhiteSpace(root)) throw new FeatureStoreException(503, "media_storage_not_configured");
        foreach (var asset in assets)
            if (!System.IO.File.Exists(ResolveStoragePath(asset.StorageKey))) throw new FeatureStoreException(409, "presskit_media_file_missing");

        var publicId = Guid.NewGuid().ToString("N");
        var storageKey = $"presskit-archives/{publicId}.zip";
        var outputPath = ResolveStoragePath(storageKey);
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(outputPath)!);
            await using (var file = new FileStream(outputPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, true))
            using (var archive = new ZipArchive(file, ZipArchiveMode.Create, leaveOpen: false))
            {
                foreach (var (asset, item) in assets.Zip(items))
                {
                    var entry = archive.CreateEntry(item.Path, CompressionLevel.Fastest);
                    await using var target = entry.Open();
                    await using var source = new FileStream(ResolveStoragePath(asset.StorageKey), FileMode.Open, FileAccess.Read, FileShare.Read, 65536, true);
                    await source.CopyToAsync(target, token);
                }
            }
            var size = new FileInfo(outputPath).Length;
            await using var zipFile = new FileStream(outputPath, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, true);
            var digest = await System.Security.Cryptography.SHA256.HashDataAsync(zipFile, token);
            await database!.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT site.PressKitArchive (PublicId, ResourceId, StorageKey, Sha256, SizeBytes) VALUES ({publicId}, {resourceId}, {storageKey}, {digest}, {size});
                """, token);
            var archiveId = await database.Database.SqlQuery<long>($"SELECT ArchiveId AS Value FROM site.PressKitArchive WHERE PublicId = {publicId}").SingleAsync(token);
            foreach (var (asset, item) in assets.Zip(items))
                await database.Database.ExecuteSqlInterpolatedAsync($"INSERT site.PressKitArchiveEntry (ArchiveId, [Path], AssetId, FileName) VALUES ({archiveId}, {item.Path}, {asset.AssetId}, {item.FileName});", token);
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                IF EXISTS (SELECT 1 FROM site.CurrentPressKitArchive WHERE ResourceId = {resourceId})
                    UPDATE site.CurrentPressKitArchive SET ArchiveId = {archiveId} WHERE ResourceId = {resourceId};
                ELSE INSERT site.CurrentPressKitArchive (ResourceId, ArchiveId) VALUES ({resourceId}, {archiveId});
                """, token);
            return outputPath;
        }
        catch
        {
            if (System.IO.File.Exists(outputPath)) System.IO.File.Delete(outputPath);
            throw;
        }
    }

    // GetArchiveAssets — получает файлы архива.
    // Вход: resourceId — ключ для поиска resource; slot — Slot; token — маркер подтверждения.
    // Результат: ArchiveAsset[].
    private async Task<ArchiveAsset[]> GetArchiveAssets(long resourceId, string slot, CancellationToken token) =>
        await database!.Database.SqlQuery<ArchiveAsset>($"""
            SELECT asset.AssetId, asset.PublicId AS MediaId, asset.OriginalFileName AS FileName, asset.StorageKey,
                   asset.MimeType, asset.SizeBytes, media.UsageKind, media.Position
            FROM site.PressKitMedia AS kitMedia INNER JOIN media.Asset AS asset ON asset.AssetId = kitMedia.AssetId
            WHERE kitMedia.ResourceId = {resourceId} AND kitMedia.Slot = {slot} AND asset.[State] = 'ready'
            ORDER BY CASE kitMedia.UsageKind WHEN 'logo' THEN 0 WHEN 'screenshot' THEN 1 ELSE 2 END, kitMedia.Position
            """).ToArrayAsync(token);

    // ToManifestItem — описывает файл в перечне содержимого архива.
    // Вход: asset — медиафайл.
    // Результат: ArchiveManifestItem.
    private static ArchiveManifestItem ToManifestItem(ArchiveAsset asset)
    {
        var safeName = Path.GetFileName(asset.FileName).Replace('/', '_').Replace('\\', '_');
        if (string.IsNullOrWhiteSpace(safeName)) safeName = asset.MediaId;
        var folder = asset.UsageKind switch { "logo" => "logo", "screenshot" => "screenshots", _ => "art" };
        var prefix = asset.UsageKind == "logo" ? "" : $"{asset.Position + 1:00}_";
        var maxNameLength = 260 - folder.Length - 1 - prefix.Length;
        if (safeName.Length > maxNameLength) safeName = safeName[^maxNameLength..];
        return new ArchiveManifestItem($"{folder}/{prefix}{safeName}", safeName, asset.MediaId, asset.MimeType, asset.SizeBytes);
    }

    // CurrentArchive — выбирает действующую сборку пресс-кита.
    // Вход: token — маркер подтверждения.
    // Результат: (string Id, string Key)? или null при отсутствии данных.
    private async Task<(string Id, string Key)?> CurrentArchive(CancellationToken token)
    {
        var row = await database!.Database.SqlQuery<CurrentArchiveRow>($"""
            SELECT archive.PublicId AS Id, archive.StorageKey AS [Key]
            FROM site.CurrentPressKitArchive AS currentArchive
            INNER JOIN site.PressKitArchive AS archive ON archive.ArchiveId = currentArchive.ArchiveId
            INNER JOIN site.Resource AS resource ON resource.ResourceId = currentArchive.ResourceId
            WHERE resource.Kind = 'presskit' AND resource.ResourceKey = N'main'
            """).SingleOrDefaultAsync(token);
        return row is null ? null : (row.Id, row.Key);
    }

    // ResolveStoragePath — определяет путь внутри хранилища.
    // Вход: key — ключ поиска.
    // Результат: string.
    private string ResolveStoragePath(string key)
    {
        var root = Path.GetFullPath(configuration["ImageStorage:Path"] ?? throw new InvalidOperationException("Media storage is not configured."));
        var path = Path.GetFullPath(Path.Combine(root, key));
        if (!path.StartsWith(root.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Storage key is outside the media root.");
        return path;
    }

    // CopyRows — переносит связанные строки между редакциями.
    // Вход: rid — Rid; token — маркер подтверждения.
    // Результат: задача без возвращаемого значения.
    private async Task CopyRows(long rid, CancellationToken token)
    {
        await database!.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT site.PressKit SELECT ResourceId, 'P', GameTitle, ShortDescription, LongDescription, Genre, ReleaseStatus, TrailerUrl, PressEmail FROM site.PressKit WHERE ResourceId = {rid} AND Slot = 'D';
            INSERT site.PressKitPlatform SELECT ResourceId, 'P', PlatformId, Position FROM site.PressKitPlatform WHERE ResourceId = {rid} AND Slot = 'D';
            INSERT site.PressKitLink SELECT ResourceId, 'P', Position, Url FROM site.PressKitLink WHERE ResourceId = {rid} AND Slot = 'D';
            INSERT site.PressKitMedia SELECT ResourceId, 'P', UsageKind, Position, AssetId FROM site.PressKitMedia WHERE ResourceId = {rid} AND Slot = 'D';
            """, token);
    }

    // GetContent — получает содержимое материала.
    // Вход: slot — Slot; token — маркер подтверждения.
    // Результат: (PressKitData Data, object[] Media)? или null при отсутствии данных.
    private async Task<(PressKitData Data, object[] Media)?> GetContent(string slot, CancellationToken token)
    {
        var row = await database!.Database.SqlQuery<PressKitRow>($"""
            SELECT kit.GameTitle, kit.ShortDescription, kit.LongDescription, kit.Genre, kit.ReleaseStatus, kit.TrailerUrl, kit.PressEmail
            FROM site.Resource resource INNER JOIN site.PressKit kit ON kit.ResourceId = resource.ResourceId AND kit.Slot = {slot}
            WHERE resource.Kind = 'presskit' AND resource.ResourceKey = N'main'
            """).SingleOrDefaultAsync(token);
        if (row is null) return null;
        var platforms = await database.Database.SqlQuery<string>($"SELECT platform.Name AS Value FROM site.PressKitPlatform link INNER JOIN site.Platform platform ON platform.PlatformId = link.PlatformId INNER JOIN site.Resource resource ON resource.ResourceId = link.ResourceId WHERE resource.Kind = 'presskit' AND resource.ResourceKey = N'main' AND link.Slot = {slot} ORDER BY link.Position").ToArrayAsync(token);
        var urls = await database.Database.SqlQuery<string>($"SELECT link.Url AS Value FROM site.PressKitLink link INNER JOIN site.Resource resource ON resource.ResourceId = link.ResourceId WHERE resource.Kind = 'presskit' AND resource.ResourceKey = N'main' AND link.Slot = {slot} ORDER BY link.Position").ToArrayAsync(token);
        var assets = await database.Database.SqlQuery<PressKitAsset>($"SELECT asset.PublicId AS Id, media.UsageKind, media.Position FROM site.PressKitMedia media INNER JOIN media.Asset asset ON asset.AssetId = media.AssetId INNER JOIN site.Resource resource ON resource.ResourceId = media.ResourceId WHERE resource.Kind = 'presskit' AND resource.ResourceKey = N'main' AND media.Slot = {slot} ORDER BY media.UsageKind, media.Position").ToArrayAsync(token);
        var logo = assets.FirstOrDefault(a => a.UsageKind == "logo")?.Id;
        var data = new PressKitData(row.GameTitle, row.ShortDescription, row.LongDescription, row.Genre, row.ReleaseStatus, platforms,
            logo, assets.Where(a => a.UsageKind == "screenshot").Select(a => a.Id).ToArray(), assets.Where(a => a.UsageKind == "art").Select(a => a.Id).ToArray(), row.TrailerUrl, row.PressEmail, urls);
        return (data, assets.Select(a => (object)new { id = a.Id, url = $"/api/images/{a.Id}" }).ToArray());
    }

    // AddMedia — добавляет медиатеку.
    // Вход: rid — Rid; kind — разновидность объекта; position — Position; id — ключ искомого объекта; token — маркер подтверждения.
    // Результат: задача без возвращаемого значения.
    private async Task AddMedia(long rid, string kind, int position, string id, CancellationToken token)
    {
        var inserted = await database!.Database.ExecuteSqlInterpolatedAsync($"INSERT site.PressKitMedia (ResourceId, Slot, UsageKind, Position, AssetId) SELECT {rid}, 'D', {kind}, {position}, AssetId FROM media.Asset WHERE PublicId = {id} AND State = 'ready'", token);
        if (inserted == 0) throw new InvalidOperationException("Media reference changed while saving the press kit.");
    }
    // ResourceId — определяет внутренний ключ ресурса.
    // Вход: token — маркер подтверждения.
    // Результат: long.
    private async Task<long> ResourceId(CancellationToken token) => await database!.Database.SqlQuery<long>($"SELECT ResourceId AS Value FROM site.Resource WHERE Kind = 'presskit' AND ResourceKey = N'main'").SingleAsync(token);
    // ResourceVersion — получает версию для контроля одновременного редактирования.
    // Вход: token — маркер подтверждения.
    // Результат: long.
    private async Task<long> ResourceVersion(CancellationToken token) => await database!.Database.SqlQuery<long>($"SELECT EditVersion AS Value FROM site.Resource WHERE Kind = 'presskit' AND ResourceKey = N'main'").SingleAsync(token);
    // EnsureSlot — обеспечивает наличие записи для выбранной редакции.
    // Вход: id — ключ искомого объекта; slot — Slot; token — маркер подтверждения.
    // Результат: int.
    private Task<int> EnsureSlot(long id, string slot, CancellationToken token) => database!.Database.ExecuteSqlInterpolatedAsync($"IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = {id} AND Slot = {slot}) INSERT site.Snapshot (ResourceId, Slot) VALUES ({id}, {slot})", token);
    // CanEdit — проверяет право редактирования материала.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private bool CanEdit() => SessionSnapshot.ReadProfile(User)?.Role is "admin" or "owner";
    // Version — извлекает версию изменяемого объекта.
    // Вход: value — проверяемое значение; status — состояние или код ответа.
    // Результат: true при выполнении условия, иначе false.
    private bool Version(out long value, out int status) { value = 0; status = 400; var header = Request.Headers.IfMatch.ToString(); if (string.IsNullOrWhiteSpace(header)) { status = 428; return false; } return header.Length > 2 && header[0] == '"' && header[^1] == '"' && long.TryParse(header.AsSpan(1, header.Length - 2), out value) && value > 0; }
    // IsValidRequestAsync — проверяет защитный токен запроса.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> IsValidRequestAsync() => (!Request.Headers.TryGetValue("Origin", out var origin) || string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) && await antiforgery.IsRequestValidAsync(HttpContext);
    // Unavailable — возвращает ответ о недоступности требуемой службы.
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private IActionResult Unavailable() => StatusCode(503, new { code = "sql_storage_required" });
    // Valid — проверяет допустимость переданных данных.
    // Вход: x — X.
    // Результат: true при выполнении условия, иначе false.
    private static bool Valid(PressKitContent x) => x.GameTitle?.Length <= 400 && x.ShortDescription?.Length <= 10000 && x.LongDescription?.Length <= 10000 && x.Genre?.Length <= 300 && x.ReleaseStatus?.Length <= 300 && x.Platforms is not null && x.SocialUrls is not null && x.ScreenshotMediaIds is not null && x.ArtMediaIds is not null;
    // ValidPublished — проверяет полноту публикуемых данных.
    // Вход: x — X.
    // Результат: true при выполнении условия, иначе false.
    private static bool ValidPublished(PressKitData x) => !string.IsNullOrWhiteSpace(x.GameTitle) && !string.IsNullOrWhiteSpace(x.ShortDescription) && !string.IsNullOrWhiteSpace(x.LongDescription) && !string.IsNullOrWhiteSpace(x.Genre) && !string.IsNullOrWhiteSpace(x.ReleaseStatus);
    // Запись PressKitContent — данные для обмена (PressKit).
    // Поля: GameTitle, ShortDescription, LongDescription, Genre, ReleaseStatus, Platforms, LogoMediaId, ScreenshotMediaIds, ArtMediaIds, TrailerUrl, PressEmail, SocialUrls.
    public sealed record PressKitContent(string? GameTitle, string? ShortDescription, string? LongDescription, string? Genre, string? ReleaseStatus, string[] Platforms, string? LogoMediaId, string[] ScreenshotMediaIds, string[] ArtMediaIds, string? TrailerUrl, string? PressEmail, string[] SocialUrls);
    // Запись PressKitData — данные для обмена (PressKit).
    // Поля: GameTitle, ShortDescription, LongDescription, Genre, ReleaseStatus, Platforms, LogoMediaId, ScreenshotMediaIds, ArtMediaIds, TrailerUrl, PressEmail, SocialUrls.
    private sealed record PressKitData(string? GameTitle, string? ShortDescription, string? LongDescription, string? Genre, string? ReleaseStatus, string[] Platforms, string? LogoMediaId, string[] ScreenshotMediaIds, string[] ArtMediaIds, string? TrailerUrl, string? PressEmail, string[] SocialUrls);
    // Запись PressKitRow — строка результата SQL (PressKit).
    // Поля: GameTitle, ShortDescription, LongDescription, Genre, ReleaseStatus, TrailerUrl, PressEmail.
    private sealed record PressKitRow(string? GameTitle, string? ShortDescription, string? LongDescription, string? Genre, string? ReleaseStatus, string? TrailerUrl, string? PressEmail);
    // Запись PressKitAsset — данные для обмена (PressKit).
    // Поля: Id, UsageKind, Position.
    private sealed record PressKitAsset(string Id, string UsageKind, int Position);
    // Запись ArchiveAsset — данные для обмена (PressKit).
    // Поля: AssetId, MediaId, FileName, StorageKey, MimeType, SizeBytes, UsageKind, Position.
    private sealed record ArchiveAsset(long AssetId, string MediaId, string FileName, string StorageKey, string MimeType, int SizeBytes, string UsageKind, int Position);
    // Запись ArchiveManifestItem — данные для обмена (PressKit).
    // Поля: Path, FileName, MediaId, MimeType, SizeBytes.
    private sealed record ArchiveManifestItem(string Path, string FileName, string MediaId, string MimeType, int SizeBytes);
    // Запись ArchiveRow — строка результата SQL (PressKit).
    // Поля: StorageKey, SizeBytes, Sha256.
    private sealed record ArchiveRow(string StorageKey, long SizeBytes, byte[] Sha256);
    // Запись CurrentArchiveRow — строка результата SQL (PressKit).
    // Поля: Id, Key.
    private sealed record CurrentArchiveRow(string Id, string Key);
}
