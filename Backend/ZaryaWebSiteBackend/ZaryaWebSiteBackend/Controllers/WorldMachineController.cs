// Модуль WorldMachineController.cs — тексты и поколения машины мира.
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ZaryaWebSite.StorageProvider;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс WorldMachineController — тексты и поколения машины мира.
// Зависимости: antiforgery — проверка защитного токена; services — получение зависимостей приложения.
[ApiController]
public sealed class WorldMachineController(IAntiforgery antiforgery, IServiceProvider services) : ControllerBase
{
    private readonly PublicationDbContext? database = services.GetService<PublicationDbContext>();

    // Public — выдаёт опубликованную версию ресурса (GET api/world-machine/texts).
    // Вход: token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/world-machine/texts")]
    public async Task<IActionResult> Public(CancellationToken token)
    {
        if (database is null) return Unavailable();
        var generation = await database.Database.SqlQuery<string>($"SELECT GenerationCode AS Value FROM site.WorldMachineGeneration WHERE GenerationId = 1").SingleOrDefaultAsync(token);
        if (generation is null) return NotFound();
        var etag = $"\"{generation}\"";
        Response.Headers.ETag = etag;
        Response.Headers.CacheControl = "public, no-cache, must-revalidate";
        if (IfNoneMatch(etag)) return StatusCode(StatusCodes.Status304NotModified);
        var rows = await ReadRows("AND publishedSnapshot.ResourceId IS NOT NULL", token);
        var items = rows.Where(row => row.PublishedTitle is not null && row.PublishedBody is not null)
            .Select(row => new { key = row.Key, title = row.PublishedTitle, bodyMarkdown = row.PublishedBody }).ToArray();
        return Ok(new { contentGeneration = generation, items });
    }

    // List — загружает список с заданными ограничениями (GET api/cms/world-machine/texts).
    // Вход: token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/world-machine/texts")]
    public async Task<IActionResult> List(CancellationToken token)
    {
        if (!CanEdit()) return Forbid();
        if (database is null) return Unavailable();
        var rows = await ReadRows("", token);
        Response.Headers.CacheControl = "no-store";
        return Ok(new { items = rows.Select(ToEntry).ToArray() });
    }

    // Get — получает запрошенную запись (GET api/cms/world-machine/texts/{textKey}).
    // Вход: textKey — Text Key; token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/world-machine/texts/{textKey}")]
    public async Task<IActionResult> Get(string textKey, CancellationToken token)
    {
        if (!CanEdit()) return Forbid();
        if (database is null) return Unavailable();
        if (!ValidKey(textKey)) return BadRequest(new { code = "invalid_text_key" });
        var row = await ReadOne(textKey, token);
        if (row is null) return NotFound();
        SetEditorHeaders(row.EditVersion);
        return Ok(ToEntry(row));
    }

    // SaveDraft — сохраняет черновик без изменения публичной версии.
    // Вход: textKey — Text Key; request — данные обрабатываемого запроса; token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPut("api/cms/world-machine/texts/{textKey}/draft")]
    public async Task<IActionResult> SaveDraft(string textKey, [FromBody] WorldMachineDraft request, CancellationToken token)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (database is null) return Unavailable();
        if (!ValidKey(textKey)) return BadRequest(new { code = "invalid_text_key" });
        if (request.Title is { Length: > 300 } || request.BodyMarkdown is { Length: > 50000 })
            return UnprocessableEntity(new { code = "text_too_long" });
        if (!TryVersion(out var expected, out var versionStatus)) return StatusCode(versionStatus, new { code = versionStatus == 428 ? "if_match_required" : "invalid_if_match" });
        await using var transaction = await database.Database.BeginTransactionAsync(token);
        var resource = await LockedResource(textKey, token);
        if (resource is null) return NotFound();
        if (resource.EditVersion != expected) return StatusCode(412, new { code = "edit_version_stale" });
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = {resource.ResourceId} AND Slot = 'D')
                INSERT site.Snapshot (ResourceId, Slot) VALUES ({resource.ResourceId}, 'D');
            UPDATE site.WorldMachineText SET Title = {request.Title}, BodyMarkdown = {request.BodyMarkdown}
              WHERE ResourceId = {resource.ResourceId} AND Slot = 'D';
            IF @@ROWCOUNT = 0 INSERT site.WorldMachineText (ResourceId, Slot, Title, BodyMarkdown)
              VALUES ({resource.ResourceId}, 'D', {request.Title}, {request.BodyMarkdown});
            UPDATE site.Resource SET EditVersion = EditVersion + 1 WHERE ResourceId = {resource.ResourceId};
            """, token);
        await transaction.CommitAsync(token);
        return await EditorResult(textKey, token);
    }

    // DiscardDraft — отбрасывает неопубликованные изменения (DELETE api/cms/world-machine/texts/{textKey}/draft).
    // Вход: textKey — Text Key; token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpDelete("api/cms/world-machine/texts/{textKey}/draft")]
    public async Task<IActionResult> DiscardDraft(string textKey, CancellationToken token)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (database is null) return Unavailable();
        if (!ValidKey(textKey)) return BadRequest(new { code = "invalid_text_key" });
        if (!TryVersion(out var expected, out var versionStatus)) return StatusCode(versionStatus, new { code = versionStatus == 428 ? "if_match_required" : "invalid_if_match" });
        await using var transaction = await database.Database.BeginTransactionAsync(token);
        var resource = await LockedResource(textKey, token);
        if (resource is null) return NotFound();
        if (resource.EditVersion != expected) return StatusCode(412, new { code = "edit_version_stale" });
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM site.WorldMachineText WHERE ResourceId = {resource.ResourceId} AND Slot = 'D';
            DELETE FROM site.Snapshot WHERE ResourceId = {resource.ResourceId} AND Slot = 'D';
            UPDATE site.Resource SET EditVersion = EditVersion + 1 WHERE ResourceId = {resource.ResourceId};
            """, token);
        await transaction.CommitAsync(token);
        return await EditorResult(textKey, token);
    }

    // Publish — выпускает подготовленную редакцию (POST api/cms/world-machine/texts/{textKey}/publish).
    // Вход: textKey — Text Key; token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/cms/world-machine/texts/{textKey}/publish")]
    public async Task<IActionResult> Publish(string textKey, CancellationToken token)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (database is null) return Unavailable();
        if (!ValidKey(textKey)) return BadRequest(new { code = "invalid_text_key" });
        if (!TryVersion(out var expected, out var versionStatus)) return StatusCode(versionStatus, new { code = versionStatus == 428 ? "if_match_required" : "invalid_if_match" });
        await using var transaction = await database.Database.BeginTransactionAsync(token);
        var resource = await LockedResource(textKey, token);
        if (resource is null) return NotFound();
        if (resource.EditVersion != expected) return StatusCode(412, new { code = "edit_version_stale" });
        var ready = await database.Database.SqlQuery<bool>($"""
            SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM site.WorldMachineText WHERE ResourceId = {resource.ResourceId} AND Slot = 'D'
                AND NULLIF(TRIM(Title), '') IS NOT NULL AND NULLIF(TRIM(BodyMarkdown), '') IS NOT NULL) THEN 1 ELSE 0 END AS bit) AS Value
            """).SingleAsync(token);
        if (!ready) return UnprocessableEntity(new { code = "draft_incomplete" });
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = {resource.ResourceId} AND Slot = 'P')
                INSERT site.Snapshot (ResourceId, Slot) VALUES ({resource.ResourceId}, 'P');
            UPDATE site.WorldMachineText SET Title = source.Title, BodyMarkdown = source.BodyMarkdown
              FROM site.WorldMachineText AS target CROSS JOIN site.WorldMachineText AS source
              WHERE target.ResourceId = {resource.ResourceId} AND target.Slot = 'P'
                AND source.ResourceId = {resource.ResourceId} AND source.Slot = 'D';
            IF @@ROWCOUNT = 0 INSERT site.WorldMachineText (ResourceId, Slot, Title, BodyMarkdown)
              SELECT ResourceId, 'P', Title, BodyMarkdown FROM site.WorldMachineText WHERE ResourceId = {resource.ResourceId} AND Slot = 'D';
            UPDATE site.Resource SET EditVersion = EditVersion + 1 WHERE ResourceId = {resource.ResourceId};
            UPDATE site.WorldMachineGeneration SET GenerationCode = CONVERT(nvarchar(36), NEWID()), UpdatedAtUtc = SYSUTCDATETIME()
              WHERE GenerationId = 1;
            """, token);
        await transaction.CommitAsync(token);
        return await EditorResult(textKey, token);
    }

    // Preview — показывает материал до публикации (GET api/cms/world-machine/preview).
    // Вход: token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/world-machine/preview")]
    public async Task<IActionResult> Preview(CancellationToken token)
    {
        if (!CanEdit()) return Forbid();
        if (database is null) return Unavailable();
        var rows = await ReadRows("", token);
        var items = rows.Where(row => row.HasPublished || row.HasDraft).Select(row =>
        {
            var item = new Dictionary<string, object?> { ["key"] = row.Key };
            var title = row.HasDraft && row.DraftTitle is not null ? row.DraftTitle : row.PublishedTitle;
            var body = row.HasDraft && row.DraftBody is not null ? row.DraftBody : row.PublishedBody;
            if (title is not null) item["title"] = title;
            if (body is not null) item["bodyMarkdown"] = body;
            return item;
        }).ToArray();
        Response.Headers.CacheControl = "no-store";
        return Ok(new { items });
    }

    // EditorResult — формирует результат для редактора CMS.
    // Вход: key — ключ поиска; token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private async Task<IActionResult> EditorResult(string key, CancellationToken token)
    {
        var row = await ReadOne(key, token);
        if (row is null) return NotFound();
        SetEditorHeaders(row.EditVersion);
        return Ok(ToEntry(row));
    }

    // ReadOne — читает одну запись по ключу.
    // Вход: key — ключ поиска; token — маркер подтверждения.
    // Результат: WorldMachineRow? или null при отсутствии данных.
    private async Task<WorldMachineRow?> ReadOne(string key, CancellationToken token) =>
        await database!.Database.SqlQuery<WorldMachineRow>($"""
            SELECT resource.ResourceKey AS [Key], resource.EditVersion,
                   CAST(CASE WHEN publishedSnapshot.ResourceId IS NULL THEN 0 ELSE 1 END AS bit) AS HasPublished,
                   published.Title AS PublishedTitle, published.BodyMarkdown AS PublishedBody,
                   CAST(CASE WHEN draftSnapshot.ResourceId IS NULL THEN 0 ELSE 1 END AS bit) AS HasDraft,
                   draft.Title AS DraftTitle, draft.BodyMarkdown AS DraftBody
            FROM site.Resource AS resource
            LEFT JOIN site.Snapshot AS publishedSnapshot ON publishedSnapshot.ResourceId = resource.ResourceId AND publishedSnapshot.Slot = 'P'
            LEFT JOIN site.WorldMachineText AS published ON published.ResourceId = resource.ResourceId AND published.Slot = 'P'
            LEFT JOIN site.Snapshot AS draftSnapshot ON draftSnapshot.ResourceId = resource.ResourceId AND draftSnapshot.Slot = 'D'
            LEFT JOIN site.WorldMachineText AS draft ON draft.ResourceId = resource.ResourceId AND draft.Slot = 'D'
            WHERE resource.Kind = 'worldMachineText' AND resource.ResourceKey = {key}
            """).SingleOrDefaultAsync(token);

    // ReadRows — загружает строки выборки.
    // Вход: extraPredicate — Extra Predicate; token — маркер подтверждения.
    // Результат: WorldMachineRow[].
    private async Task<WorldMachineRow[]> ReadRows(string extraPredicate, CancellationToken token)
    {
        var sql = $"""
            SELECT resource.ResourceKey AS [Key], resource.EditVersion,
                   CAST(CASE WHEN publishedSnapshot.ResourceId IS NULL THEN 0 ELSE 1 END AS bit) AS HasPublished,
                   published.Title AS PublishedTitle, published.BodyMarkdown AS PublishedBody,
                   CAST(CASE WHEN draftSnapshot.ResourceId IS NULL THEN 0 ELSE 1 END AS bit) AS HasDraft,
                   draft.Title AS DraftTitle, draft.BodyMarkdown AS DraftBody
            FROM site.Resource AS resource
            LEFT JOIN site.Snapshot AS publishedSnapshot ON publishedSnapshot.ResourceId = resource.ResourceId AND publishedSnapshot.Slot = 'P'
            LEFT JOIN site.WorldMachineText AS published ON published.ResourceId = resource.ResourceId AND published.Slot = 'P'
            LEFT JOIN site.Snapshot AS draftSnapshot ON draftSnapshot.ResourceId = resource.ResourceId AND draftSnapshot.Slot = 'D'
            LEFT JOIN site.WorldMachineText AS draft ON draft.ResourceId = resource.ResourceId AND draft.Slot = 'D'
            WHERE resource.Kind = 'worldMachineText' {extraPredicate}
            ORDER BY resource.ResourceKey
            """;
        return await database!.Database.SqlQueryRaw<WorldMachineRow>(sql).ToArrayAsync(token);
    }

    // LockedResource — выбирает и блокирует ресурс на время изменения.
    // Вход: key — ключ поиска; token — маркер подтверждения.
    // Результат: ResourceRow? или null при отсутствии данных.
    private async Task<ResourceRow?> LockedResource(string key, CancellationToken token) =>
        await database!.Database.SqlQuery<ResourceRow>($"SELECT ResourceId, EditVersion FROM site.Resource WITH (UPDLOCK, HOLDLOCK) WHERE Kind = 'worldMachineText' AND ResourceKey = {key}").SingleOrDefaultAsync(token);

    // ToEntry — формирует представление элемент списка.
    // Вход: row — строка выборки.
    // Результат: object.
    private static object ToEntry(WorldMachineRow row)
    {
        var result = new Dictionary<string, object?> { ["key"] = row.Key, ["editVersion"] = row.EditVersion };
        if (row.HasPublished) result["published"] = ToContent(row.PublishedTitle, row.PublishedBody);
        if (row.HasDraft) result["draft"] = ToContent(row.DraftTitle, row.DraftBody);
        return result;
    }

    // ToContent — формирует представление содержимое материала.
    // Вход: title — заголовок материала; body — содержимое запроса.
    // Результат: Dictionary<string, object?> или null при отсутствии данных.
    private static Dictionary<string, object?> ToContent(string? title, string? body)
    {
        var result = new Dictionary<string, object?>();
        if (title is not null) result["title"] = title;
        if (body is not null) result["bodyMarkdown"] = body;
        return result;
    }

    // SetEditorHeaders — добавляет в ответ заголовки версии и кеширования.
    // Вход: version — номер версии.
    // Результат: значение не возвращается.
    private void SetEditorHeaders(long version)
    {
        Response.Headers.ETag = $"\"{version}\"";
        Response.Headers.CacheControl = "no-store";
    }

    // TryVersion — пытается определить версию записи.
    // Вход: version — номер версии; status — состояние или код ответа.
    // Результат: true при выполнении условия, иначе false.
    private bool TryVersion(out long version, out int status)
    {
        version = 0;
        var header = Request.Headers.IfMatch.ToString();
        status = string.IsNullOrWhiteSpace(header) ? 428 : 400;
        if (string.IsNullOrWhiteSpace(header)) return false;
        if (header.Length > 150 || header.Length < 3 || header[0] != '"' || header[^1] != '"' ||
            header.AsSpan(1, header.Length - 2).IndexOfAny('"', '\r', '\n') >= 0) return false;
        if (!long.TryParse(header.AsSpan(1, header.Length - 2), out version) || version < 1) return false;
        status = 200;
        return true;
    }

    // IfNoneMatch — сравнивает версию ресурса с заголовком If-None-Match.
    // Вход: etag — Etag.
    // Результат: true при выполнении условия, иначе false.
    private bool IfNoneMatch(string etag)
    {
        foreach (var value in Request.Headers.IfNoneMatch)
            foreach (var candidate in value?.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries) ?? [])
            {
                if (candidate == "*") return true;
                var weak = candidate.StartsWith("W/", StringComparison.OrdinalIgnoreCase) ? candidate[2..] : candidate;
                if (string.Equals(weak, etag, StringComparison.Ordinal)) return true;
            }
        return false;
    }

    // IsValidRequestAsync — проверяет защитный токен запроса.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> IsValidRequestAsync() =>
        (!Request.Headers.TryGetValue("Origin", out var origin) ||
         string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) &&
        await antiforgery.IsRequestValidAsync(HttpContext);

    // CanEdit — проверяет право редактирования материала.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private bool CanEdit() => SessionSnapshot.ReadProfile(User)?.Role is "admin" or "owner";
    // Unavailable — возвращает ответ о недоступности требуемой службы.
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private IActionResult Unavailable() => StatusCode(503, new { code = "sql_storage_required" });
    // ValidKey — проверяет допустимость ключа текстового блока.
    // Вход: key — ключ поиска.
    // Результат: true при выполнении условия, иначе false.
    private static bool ValidKey(string key) => key.Length is > 0 and <= 128;

    // Запись WorldMachineDraft — данные для обмена (WorldMachine).
    // Поля: Title, BodyMarkdown.
    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public sealed record WorldMachineDraft(string? Title, string? BodyMarkdown);
    // Запись ResourceRow — строка результата SQL (WorldMachine).
    // Поля: ResourceId, EditVersion.
    private sealed record ResourceRow(long ResourceId, long EditVersion);
    // Запись WorldMachineRow — строка результата SQL (WorldMachine).
    // Поля: Key, EditVersion, HasPublished, PublishedTitle, PublishedBody, HasDraft, DraftTitle, DraftBody.
    private sealed record WorldMachineRow(string Key, long EditVersion, bool HasPublished, string? PublishedTitle,
        string? PublishedBody, bool HasDraft, string? DraftTitle, string? DraftBody);
}
