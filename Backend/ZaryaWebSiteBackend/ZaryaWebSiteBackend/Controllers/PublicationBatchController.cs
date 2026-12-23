// Модуль PublicationBatchController.cs — групповой выпуск материалов.
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ZaryaWebSite.StorageProvider;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс PublicationBatchController — групповой выпуск материалов.
// Зависимости: antiforgery — проверка защитного токена; services — получение зависимостей приложения; configuration — настройки приложения.
[ApiController]
[Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
public sealed class PublicationBatchController(IAntiforgery antiforgery, IServiceProvider services,
    IConfiguration configuration) : ControllerBase
{
    private readonly PublicationDbContext? database = services.GetService<PublicationDbContext>();
    private readonly SqlWebsiteFeatures? store = services.GetService<SqlWebsiteFeatures>();

    // Validate — проверяет входные поля по правилам операции (POST api/cms/publication-batches/validate).
    // Вход: request — данные обрабатываемого запроса; token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/cms/publication-batches/validate")]
    public async Task<IActionResult> Validate([FromBody] BatchRequest request, CancellationToken token)
    {
        if (!CanEdit()) return Forbid();
        if (!await ValidRequest()) return Forbid();
        if (database is null) return Unavailable();
        if (!ValidItems(request, out var error)) return BadRequest(new { code = error });
        var checks = new List<BatchCheck>(request.Items.Length);
        foreach (var item in request.Items) checks.Add(await Check(item, token));
        Response.Headers.CacheControl = "no-store";
        return Ok(new { canPublish = checks.All(check => check.Ready), items = checks });
    }

    // Publish — выпускает подготовленную редакцию (POST api/cms/publication-batches/publish).
    // Вход: request — данные обрабатываемого запроса; token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/cms/publication-batches/publish")]
    public async Task<IActionResult> Publish([FromBody] BatchRequest request, CancellationToken token)
    {
        if (!CanEdit()) return Forbid();
        if (!await ValidRequest()) return Forbid();
        if (database is null || store is null) return Unavailable();
        if (!ValidItems(request, out var error)) return BadRequest(new { code = error });
        var key = Request.Headers["Idempotency-Key"].ToString();
        if (key.Length is < 16 or > 128) return BadRequest(new { code = "invalid_idempotency_key" });
        var profile = SessionSnapshot.ReadProfile(User)!;
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/') ?? throw new InvalidOperationException("Keycloak issuer is not configured.");
        var actorId = await store.EnsureAccountAsync(issuer, profile.Id, profile.Role, profile.DisplayName, token);
        var hash = SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(request));
        var batchId = Guid.NewGuid();
        await using (var reservation = await database.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token))
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                DELETE item FROM ops.PublicationBatchItem AS item INNER JOIN ops.PublicationBatch AS batch ON batch.BatchId = item.BatchId
                WHERE batch.ActorUserId = {actorId} AND batch.OperationCode = 'publish' AND batch.IdempotencyKey = {key} AND batch.ExpiresAtUtc <= SYSUTCDATETIME();
                DELETE FROM ops.PublicationBatch WHERE ActorUserId = {actorId} AND OperationCode = 'publish' AND IdempotencyKey = {key} AND ExpiresAtUtc <= SYSUTCDATETIME();
                """, token);
            var prior = await database.Database.SqlQuery<BatchPrior>($"""
                SELECT BatchId, RequestHash, [State], CompletedAtUtc AS CompletedAt, LeaseUntilUtc AS LeaseUntil
                FROM ops.PublicationBatch WITH (UPDLOCK, HOLDLOCK)
                WHERE ActorUserId = {actorId} AND OperationCode = 'publish' AND IdempotencyKey = {key}
                """).SingleOrDefaultAsync(token);
            if (prior is not null)
            {
                if (!CryptographicOperations.FixedTimeEquals(prior.RequestHash, hash)) return Conflict(new { code = "IDEMPOTENCY_KEY_REUSED" });
                if (prior.State == "succeeded")
                {
                    var saved = await database.Database.SqlQuery<BatchSavedItem>($"""
                        SELECT resource.Kind AS Type, resource.ResourceKey, item.NewEditVersion
                        FROM ops.PublicationBatchItem AS item INNER JOIN site.Resource AS resource ON resource.ResourceId = item.ResourceId
                        WHERE item.BatchId = {prior.BatchId} ORDER BY item.Position
                        """).ToArrayAsync(token);
                    await reservation.CommitAsync(token);
                    Response.Headers.CacheControl = "no-store";
                    return Ok(new { batchId = prior.BatchId.ToString("N"), publishedAt = new DateTimeOffset(DateTime.SpecifyKind(prior.CompletedAt!.Value, DateTimeKind.Utc)),
                        items = saved.Select(item => new { type = FromResourceKind(item.Type), resourceKey = FromResourceKey(FromResourceKind(item.Type), item.ResourceKey), newEditVersion = item.NewEditVersion }) });
                }
                if (prior.State == "in_progress" && prior.LeaseUntil > DateTime.UtcNow) return Conflict(new { code = "IDEMPOTENCY_IN_PROGRESS" });
                if (prior.State != "in_progress") return Conflict(new { code = "idempotent_operation_failed" });
                batchId = prior.BatchId;
                await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE ops.PublicationBatch SET LeaseUntilUtc = DATEADD(minute, 5, SYSUTCDATETIME()) WHERE BatchId = {batchId}", token);
            }
            else
            {
                var preliminary = new List<BatchCheck>(request.Items.Length);
                foreach (var item in request.Items) preliminary.Add(await Check(item, token, lockResource: true));
                if (preliminary.Any(check => !check.Ready)) return ValidationFailure(preliminary);
                await database.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT ops.PublicationBatch (BatchId, ActorUserId, OperationCode, IdempotencyKey, RequestHash, [State], LeaseUntilUtc, ExpiresAtUtc)
                    VALUES ({batchId}, {actorId}, 'publish', {key}, {hash}, 'in_progress', DATEADD(minute, 5, SYSUTCDATETIME()), DATEADD(day, 1, SYSUTCDATETIME()));
                    """, token);
            }
            await reservation.CommitAsync(token);
        }

        await using var tx = await database.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, token);
        var checks = new List<BatchCheck>(request.Items.Length);
        foreach (var item in request.Items) checks.Add(await Check(item, token, lockResource: true));
        if (checks.Any(check => !check.Ready))
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM ops.PublicationBatch WHERE BatchId = {batchId} AND [State] = 'in_progress'", token);
            await tx.CommitAsync(token);
            return ValidationFailure(checks);
        }
        var archiveFiles = new List<string>();
        try
        {
            var deletingFaq = new List<long>();
            foreach (var item in request.Items.Where(item => item.Type == "faqItem"))
            {
                var (kind, resourceKey) = ToResource(item);
                var faqId = await ResourceId(kind, resourceKey, token);
                var isDelete = await database.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN PendingAction = 'delete' THEN 1 ELSE 0 END AS bit) AS Value FROM site.FaqItem WHERE ResourceId = {faqId}").SingleAsync(token);
                if (isDelete) deletingFaq.Add(faqId);
            }
            var published = new List<object>(request.Items.Length);
            for (var position = 0; position < request.Items.Length; position++)
            {
                var item = request.Items[position];
                var (kind, resourceKey) = ToResource(item);
                var resourceId = await ResourceId(kind, resourceKey, token);
                await database.Database.ExecuteSqlInterpolatedAsync($"INSERT ops.PublicationBatchItem (BatchId, ResourceId, ExpectedEditVersion, Position) VALUES ({batchId}, {resourceId}, {item.ExpectedEditVersion}, {position})", token);
                await PublishItem(item, resourceId, token, archiveFiles);
                await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE site.Resource SET EditVersion = EditVersion + 1 WHERE ResourceId = {resourceId}", token);
                var next = await database.Database.SqlQuery<long>($"SELECT EditVersion AS Value FROM site.Resource WHERE ResourceId = {resourceId}").SingleAsync(token);
                await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE ops.PublicationBatchItem SET NewEditVersion = {next} WHERE BatchId = {batchId} AND ResourceId = {resourceId}", token);
                published.Add(new { type = item.Type, resourceKey = item.ResourceKey, newEditVersion = next });
            }
            foreach (var faqId in deletingFaq)
                await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM site.FaqOrderEntry WHERE FaqId = {faqId}", token);
            await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE ops.PublicationBatch SET [State] = 'succeeded', CompletedAtUtc = SYSUTCDATETIME(), LeaseUntilUtc = NULL WHERE BatchId = {batchId}", token);
            var completedAt = await database.Database.SqlQuery<DateTime>($"SELECT CompletedAtUtc AS Value FROM ops.PublicationBatch WHERE BatchId = {batchId}").SingleAsync(token);
            await tx.CommitAsync(token);
            Response.Headers.CacheControl = "no-store";
            return Ok(new { batchId = batchId.ToString("N"), publishedAt = new DateTimeOffset(DateTime.SpecifyKind(completedAt, DateTimeKind.Utc)), items = published });
        }
        catch (FeatureStoreException exception)
        {
            foreach (var file in archiveFiles) if (System.IO.File.Exists(file)) System.IO.File.Delete(file);
            return StatusCode(exception.StatusCode, new { code = exception.Message });
        }
        catch
        {
            foreach (var file in archiveFiles) if (System.IO.File.Exists(file)) System.IO.File.Delete(file);
            throw;
        }
    }

    // Check — проверяет допустимость операции.
    // Вход: item — текущая запись; token — маркер подтверждения; lockResource — Lock Resource.
    // Результат: BatchCheck.
    private async Task<BatchCheck> Check(BatchItem item, CancellationToken token, bool lockResource = false)
    {
        var (kind, resourceKey) = ToResource(item);
        var resource = lockResource
            ? await database!.Database.SqlQuery<ResourceRow>($"SELECT ResourceId, EditVersion FROM site.Resource WITH (UPDLOCK, HOLDLOCK) WHERE Kind = {kind} AND ResourceKey = {resourceKey}").SingleOrDefaultAsync(token)
            : await database!.Database.SqlQuery<ResourceRow>($"SELECT ResourceId, EditVersion FROM site.Resource WHERE Kind = {kind} AND ResourceKey = {resourceKey}").SingleOrDefaultAsync(token);
        var issues = new List<BatchIssue>();
        if (resource is null) issues.Add(new("resource_not_found", "Черновик не найден."));
        else
        {
            if (resource.EditVersion != item.ExpectedEditVersion) issues.Add(new("edit_version_stale", "Версия ресурса изменилась."));
            if (!await DraftReady(item.Type, resource.ResourceId, token, issues)) { }
        }
        return new(item.Type, item.ResourceKey, issues.Count == 0, issues.ToArray());
    }

    // DraftReady — проверяет заполнение обязательных полей черновика.
    // Вход: type — вид данных; id — ключ искомого объекта; token — маркер подтверждения; issues — Issues.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> DraftReady(string type, long id, CancellationToken token, List<BatchIssue> issues)
    {
        bool ready;
        switch (type)
        {
            case "faqItem":
                var action = await database!.Database.SqlQuery<string?>($"SELECT PendingAction AS Value FROM site.FaqItem WHERE ResourceId = {id}").SingleOrDefaultAsync(token);
                ready = action == "delete" || action == "upsert" && await database.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM site.FaqContent WHERE ResourceId = {id} AND Slot = 'D' AND NULLIF(TRIM(Question),'') IS NOT NULL AND NULLIF(TRIM(AnswerMarkdown),'') IS NOT NULL) THEN 1 ELSE 0 END AS bit) AS Value").SingleAsync(token);
                if (action is null) issues.Add(new("draft_missing", "Для FAQ не подготовлен черновик."));
                else if (!ready) issues.Add(new("draft_incomplete", "В черновике FAQ должны быть вопрос и ответ."));
                return ready;
            case "faqOrder":
                ready = await database!.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM site.FaqOrderEntry WHERE OrderResourceId = {id} AND Slot = 'D') AND NOT EXISTS (SELECT 1 FROM site.FaqItem item WHERE item.PendingAction = 'upsert' AND NOT EXISTS (SELECT 1 FROM site.FaqOrderEntry entry WHERE entry.OrderResourceId = {id} AND entry.Slot = 'D' AND entry.FaqId = item.ResourceId)) THEN 1 ELSE 0 END AS bit) AS Value").SingleAsync(token);
                break;
            case "presskit":
                ready = await database!.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM site.PressKit WHERE ResourceId = {id} AND Slot = 'D' AND NULLIF(TRIM(GameTitle),'') IS NOT NULL AND NULLIF(TRIM(ShortDescription),'') IS NOT NULL AND NULLIF(TRIM(LongDescription),'') IS NOT NULL AND NULLIF(TRIM(Genre),'') IS NOT NULL AND NULLIF(TRIM(ReleaseStatus),'') IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM site.PressKitMedia media INNER JOIN media.Asset asset ON asset.AssetId = media.AssetId WHERE media.ResourceId = {id} AND media.Slot = 'D' AND asset.State <> 'ready') THEN 1 ELSE 0 END AS bit) AS Value").SingleAsync(token);
                if (ready && !await PressKitFilesExist(id, token)) { ready = false; issues.Add(new("archive_media_missing", "Не все файлы PressKit доступны для ZIP.")); }
                break;
            case "gameSummary":
                ready = await database!.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM site.GameSummary WHERE ResourceId = {id} AND Slot = 'D' AND NULLIF(TRIM(ShortDescription),'') IS NOT NULL) THEN 1 ELSE 0 END AS bit) AS Value").SingleAsync(token);
                break;
            case "worldMachineText":
                ready = await database!.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM site.WorldMachineText WHERE ResourceId = {id} AND Slot = 'D' AND NULLIF(TRIM(Title),'') IS NOT NULL AND NULLIF(TRIM(BodyMarkdown),'') IS NOT NULL) THEN 1 ELSE 0 END AS bit) AS Value").SingleAsync(token);
                break;
            default: ready = false; break;
        }
        if (!ready && issues.Count == 0) issues.Add(new("draft_incomplete", "Черновик отсутствует или не заполнен."));
        return ready;
    }

    // PublishItem — публикует элемент списка.
    // Вход: item — текущая запись; id — ключ искомого объекта; token — маркер подтверждения; archiveFiles — архив Files.
    // Результат: задача без возвращаемого значения.
    private async Task PublishItem(BatchItem item, long id, CancellationToken token, List<string> archiveFiles)
    {
        switch (item.Type)
        {
            case "faqItem":
                await database!.Database.ExecuteSqlInterpolatedAsync($"""
                    IF EXISTS (SELECT 1 FROM site.FaqItem WHERE ResourceId = {id} AND PendingAction = 'delete')
                    BEGIN
                      DELETE FROM site.FaqOrderEntry WHERE FaqId = {id}; DELETE FROM site.FaqContent WHERE ResourceId = {id};
                      UPDATE site.FaqItem SET PendingAction = NULL WHERE ResourceId = {id};
                    END
                    ELSE
                    BEGIN
                      IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = {id} AND Slot = 'P') INSERT site.Snapshot (ResourceId, Slot) VALUES ({id}, 'P');
                      DELETE FROM site.FaqContent WHERE ResourceId = {id} AND Slot = 'P';
                      INSERT site.FaqContent (ResourceId, Slot, Question, AnswerMarkdown) SELECT ResourceId, 'P', Question, AnswerMarkdown FROM site.FaqContent WHERE ResourceId = {id} AND Slot = 'D';
                      UPDATE site.FaqItem SET PendingAction = NULL WHERE ResourceId = {id};
                    END
                    """, token);
                break;
            case "faqOrder":
                await database!.Database.ExecuteSqlInterpolatedAsync($"""
                    IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = {id} AND Slot = 'P') INSERT site.Snapshot (ResourceId, Slot) VALUES ({id}, 'P');
                    DELETE FROM site.FaqOrderEntry WHERE OrderResourceId = {id} AND Slot = 'P';
                    INSERT site.FaqOrderEntry (OrderResourceId, Slot, FaqId, Position) SELECT OrderResourceId, 'P', FaqId, Position FROM site.FaqOrderEntry WHERE OrderResourceId = {id} AND Slot = 'D';
                    """, token);
                break;
            case "gameSummary":
                await CopySlot(id, "site.GameSummary", "ShortDescription, Tagline", token);
                break;
            case "worldMachineText":
                await CopySlot(id, "site.WorldMachineText", "Title, BodyMarkdown", token);
                await database!.Database.ExecuteSqlInterpolatedAsync($"UPDATE site.WorldMachineGeneration SET GenerationCode = CONVERT(nvarchar(128), NEWID()), UpdatedAtUtc = SYSUTCDATETIME() WHERE GenerationId = 1", token);
                break;
            case "presskit":
                await database!.Database.ExecuteSqlInterpolatedAsync($"""
                    IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = {id} AND Slot = 'P') INSERT site.Snapshot (ResourceId, Slot) VALUES ({id}, 'P');
                    DELETE FROM site.PressKitPlatform WHERE ResourceId = {id} AND Slot = 'P'; DELETE FROM site.PressKitLink WHERE ResourceId = {id} AND Slot = 'P';
                    DELETE FROM site.PressKitMedia WHERE ResourceId = {id} AND Slot = 'P'; DELETE FROM site.PressKit WHERE ResourceId = {id} AND Slot = 'P';
                    INSERT site.PressKit SELECT ResourceId, 'P', GameTitle, ShortDescription, LongDescription, Genre, ReleaseStatus, TrailerUrl, PressEmail FROM site.PressKit WHERE ResourceId = {id} AND Slot = 'D';
                    INSERT site.PressKitPlatform SELECT ResourceId, 'P', PlatformId, Position FROM site.PressKitPlatform WHERE ResourceId = {id} AND Slot = 'D';
                    INSERT site.PressKitLink SELECT ResourceId, 'P', Position, Url FROM site.PressKitLink WHERE ResourceId = {id} AND Slot = 'D';
                    INSERT site.PressKitMedia SELECT ResourceId, 'P', UsageKind, Position, AssetId FROM site.PressKitMedia WHERE ResourceId = {id} AND Slot = 'D';
                    """, token);
                archiveFiles.Add(await BuildArchive(id, token));
                break;
        }
    }

    // CopySlot — копирует содержимое между редакциями.
    // Вход: id — ключ искомого объекта; table — Table; columns — Columns; token — маркер подтверждения.
    // Результат: задача без возвращаемого значения.
    private async Task CopySlot(long id, string table, string columns, CancellationToken token)
    {
        // Table and column names are selected exclusively from this private allowlist.
        var sql = $"IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = {{0}} AND Slot = 'P') INSERT site.Snapshot (ResourceId, Slot) VALUES ({{0}}, 'P'); DELETE FROM {table} WHERE ResourceId = {{0}} AND Slot = 'P'; INSERT {table} (ResourceId, Slot, {columns}) SELECT ResourceId, 'P', {columns} FROM {table} WHERE ResourceId = {{0}} AND Slot = 'D';";
        await database!.Database.ExecuteSqlRawAsync(sql, new object[] { id }, token);
    }

    // BuildArchive — собирает архив материалов пресс-кита.
    // Вход: id — ключ искомого объекта; token — маркер подтверждения.
    // Результат: string.
    private async Task<string> BuildArchive(long id, CancellationToken token)
    {
        var root = Path.GetFullPath(configuration["ImageStorage:Path"] ?? throw new InvalidOperationException("Image storage path is missing."));
        var assets = await database!.Database.SqlQuery<ArchiveAsset>($"""
            SELECT asset.AssetId, asset.PublicId AS MediaId, asset.OriginalFileName AS FileName, asset.StorageKey, asset.MimeType, asset.SizeBytes,
                   media.UsageKind, media.Position
            FROM site.PressKitMedia AS media INNER JOIN media.Asset AS asset ON asset.AssetId = media.AssetId
            WHERE media.ResourceId = {id} AND media.Slot = 'P' ORDER BY CASE media.UsageKind WHEN 'logo' THEN 0 WHEN 'screenshot' THEN 1 ELSE 2 END, media.Position
            """).ToArrayAsync(token);
        var entries = assets.Select(asset => ToEntry(asset)).ToArray();
        var publicId = Guid.NewGuid().ToString("N"); var key = $"presskit-archives/{publicId}.zip"; var file = SafePath(root, key);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        try
        {
            await using (var stream = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, true))
            using (var zip = new ZipArchive(stream, ZipArchiveMode.Create))
                foreach (var pair in assets.Zip(entries))
                {
                    var source = SafePath(root, pair.First.StorageKey);
                    if (!System.IO.File.Exists(source)) throw new FeatureStoreException(409, "presskit_media_file_missing");
                    var entry = zip.CreateEntry(pair.Second.Path, CompressionLevel.Fastest);
                    await using var target = entry.Open(); await using var input = new FileStream(source, FileMode.Open, FileAccess.Read, FileShare.Read, 65536, true);
                    await input.CopyToAsync(target, token);
                }
            var bytes = await System.IO.File.ReadAllBytesAsync(file, token); var digest = SHA256.HashData(bytes); var size = bytes.LongLength;
            await database.Database.ExecuteSqlInterpolatedAsync($"INSERT site.PressKitArchive (PublicId, ResourceId, StorageKey, Sha256, SizeBytes) VALUES ({publicId}, {id}, {key}, {digest}, {size})", token);
            var archiveId = await database.Database.SqlQuery<long>($"SELECT ArchiveId AS Value FROM site.PressKitArchive WHERE PublicId = {publicId}").SingleAsync(token);
            foreach (var entry in entries)
                await database.Database.ExecuteSqlInterpolatedAsync($"INSERT site.PressKitArchiveEntry (ArchiveId, [Path], AssetId, FileName) VALUES ({archiveId}, {entry.Path}, {entry.AssetId}, {entry.FileName})", token);
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                IF EXISTS (SELECT 1 FROM site.CurrentPressKitArchive WHERE ResourceId = {id}) UPDATE site.CurrentPressKitArchive SET ArchiveId = {archiveId} WHERE ResourceId = {id};
                ELSE INSERT site.CurrentPressKitArchive (ResourceId, ArchiveId) VALUES ({id}, {archiveId});
                """, token);
            return file;
        }
        catch { if (System.IO.File.Exists(file)) System.IO.File.Delete(file); throw; }
    }

    // PressKitFilesExist — проверяет наличие файлов архива для прессы.
    // Вход: id — ключ искомого объекта; token — маркер подтверждения.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> PressKitFilesExist(long id, CancellationToken token)
    {
        var root = configuration["ImageStorage:Path"];
        if (string.IsNullOrWhiteSpace(root)) return false;
        var files = await database!.Database.SqlQuery<string>($"SELECT asset.StorageKey AS Value FROM site.PressKitMedia AS media INNER JOIN media.Asset AS asset ON asset.AssetId = media.AssetId WHERE media.ResourceId = {id} AND media.Slot = 'D'").ToArrayAsync(token);
        try { return files.All(key => System.IO.File.Exists(SafePath(Path.GetFullPath(root), key))); } catch { return false; }
    }

    // ResourceId — определяет внутренний ключ ресурса.
    // Вход: kind — разновидность объекта; key — ключ поиска; token — маркер подтверждения.
    // Результат: long.
    private async Task<long> ResourceId(string kind, string key, CancellationToken token) =>
        await database!.Database.SqlQuery<long>($"SELECT ResourceId AS Value FROM site.Resource WHERE Kind = {kind} AND ResourceKey = {key}").SingleAsync(token);
    // ToResource — сопоставляет элемент с ресурсом сайта.
    // Вход: item — текущая запись.
    // Результат: (string Kind, string Key).
    private static (string Kind, string Key) ToResource(BatchItem item) => item.Type switch
    {
        "faqItem" => ("faqItem", item.ResourceKey), "faqOrder" => ("faqOrder", "main"), "presskit" => ("presskit", "main"),
        "gameSummary" => ("gameSummary", "main"), "worldMachineText" => ("worldMachineText", item.ResourceKey), _ => throw new ArgumentOutOfRangeException(nameof(item.Type))
    };
    // FromResourceKind — определяет вид элемента по типу ресурса.
    // Вход: kind — разновидность объекта.
    // Результат: string.
    private static string FromResourceKind(string kind) => kind switch { "faqItem" => "faqItem", "faqOrder" => "faqOrder", "presskit" => "presskit", "gameSummary" => "gameSummary", "worldMachineText" => "worldMachineText", _ => kind };
    // FromResourceKey — определяет элемент по ключу ресурса.
    // Вход: type — вид данных; key — ключ поиска.
    // Результат: string.
    private static string FromResourceKey(string type, string key) => type switch { "faqOrder" => "faq-order", "presskit" => "presskit", "gameSummary" => "game-summary", _ => key };
    // CanEdit — проверяет право редактирования материала.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private bool CanEdit() => SessionSnapshot.ReadProfile(User)?.Role is "admin" or "owner";
    // Unavailable — возвращает ответ о недоступности требуемой службы.
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private IActionResult Unavailable() => StatusCode(503, new { code = "sql_storage_required" });
    // ValidationFailure — возвращает описание нарушенного ограничения.
    // Вход: checks — Checks.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private IActionResult ValidationFailure(List<BatchCheck> checks)
    {
        if (checks.SelectMany(check => check.Issues).Any(issue => issue.Code == "edit_version_stale"))
            return StatusCode(412, new { code = "edit_version_stale", items = checks });
        if (checks.SelectMany(check => check.Issues).Any(issue => issue.Code == "resource_not_found"))
            return NotFound(new { code = "resource_not_found", items = checks });
        return UnprocessableEntity(new { code = "batch_validation_failed", items = checks });
    }
    // ValidRequest — проверяет допустимость параметров запроса.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> ValidRequest() => (!Request.Headers.TryGetValue("Origin", out var origin) || string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) && await antiforgery.IsRequestValidAsync(HttpContext);
    // ValidItems — проверяет состав пакетной операции.
    // Вход: request — данные обрабатываемого запроса; code — код операции или подтверждения.
    // Результат: true при выполнении условия, иначе false.
    private static bool ValidItems(BatchRequest request, out string code)
    {
        code = "invalid_batch";
        if (request.Items is null || request.Items.Length is < 1 or > 100) return false;
        if (request.Items.Any(item => item is null || item.ResourceKey is null || item.Type is null || item.ExpectedEditVersion < 1 || item.ResourceKey.Length is < 1 or > 128 || item.Type is not ("worldMachineText" or "faqItem" or "faqOrder" or "presskit" or "gameSummary"))) return false;
        if (request.Items.Any(item => item.Type == "faqOrder" && item.ResourceKey != "faq-order" || item.Type == "presskit" && item.ResourceKey != "presskit" || item.Type == "gameSummary" && item.ResourceKey != "game-summary")) return false;
        if (request.Items.Select(item => (item.Type, item.ResourceKey)).Distinct().Count() != request.Items.Length) { code = "duplicate_batch_item"; return false; }
        return true;
    }
    // SafePath — проверяет принадлежность пути разрешённому каталогу.
    // Вход: root — корневой каталог или узел; key — ключ поиска.
    // Результат: string.
    private static string SafePath(string root, string key)
    {
        var fullRoot = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var fullPath = Path.GetFullPath(Path.Combine(fullRoot, key));
        if (!fullPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Storage key outside root.");
        return fullPath;
    }
    // ToEntry — формирует представление элемент списка.
    // Вход: asset — медиафайл.
    // Результат: ArchiveEntry.
    private static ArchiveEntry ToEntry(ArchiveAsset asset)
    {
        var name = Path.GetFileName(asset.FileName).Replace('/', '_').Replace('\\', '_');
        if (string.IsNullOrWhiteSpace(name)) name = asset.MediaId;
        var folder = asset.UsageKind switch { "logo" => "logo", "screenshot" => "screenshots", _ => "art" };
        var prefix = asset.UsageKind == "logo" ? "" : $"{asset.Position + 1:00}_";
        var maxNameLength = 260 - folder.Length - 1 - prefix.Length;
        if (name.Length > maxNameLength) name = name[^maxNameLength..];
        return new($"{folder}/{prefix}{name}", name, asset.AssetId);
    }
    // Запись ResourceRow — строка результата SQL (PublicationBatch).
    // Поля: ResourceId, EditVersion.
    private sealed record ResourceRow(long ResourceId, long EditVersion);
    // Запись BatchPrior — данные для обмена (PublicationBatch).
    // Поля: BatchId, RequestHash, State, CompletedAt, LeaseUntil.
    private sealed record BatchPrior(Guid BatchId, byte[] RequestHash, string State, DateTime? CompletedAt, DateTime? LeaseUntil);
    // Запись BatchSavedItem — данные для обмена (PublicationBatch).
    // Поля: Type, ResourceKey, NewEditVersion.
    private sealed record BatchSavedItem(string Type, string ResourceKey, long NewEditVersion);
    // Запись BatchCheck — данные для обмена (PublicationBatch).
    // Поля: Type, ResourceKey, Ready, Issues.
    private sealed record BatchCheck(string Type, string ResourceKey, bool Ready, BatchIssue[] Issues);
    // Запись BatchIssue — данные для обмена (PublicationBatch).
    // Поля: Code, Message, FieldPath.
    private sealed record BatchIssue(string Code, string Message, string? FieldPath = null);
    // Запись ArchiveAsset — данные для обмена (PublicationBatch).
    // Поля: AssetId, MediaId, FileName, StorageKey, MimeType, SizeBytes, UsageKind, Position.
    private sealed record ArchiveAsset(long AssetId, string MediaId, string FileName, string StorageKey, string MimeType, int SizeBytes, string UsageKind, int Position);
    // Запись ArchiveEntry — данные для обмена (PublicationBatch).
    // Поля: Path, FileName, AssetId.
    private sealed record ArchiveEntry(string Path, string FileName, long AssetId);
    // Запись BatchItem — данные для обмена (PublicationBatch).
    // Поля: Type, ResourceKey, ExpectedEditVersion.
    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public sealed record BatchItem(string Type, string ResourceKey, long ExpectedEditVersion);
    // Запись BatchRequest — поля запроса (PublicationBatch).
    // Поля: Items.
    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public sealed record BatchRequest(BatchItem[] Items);
}
