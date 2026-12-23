// Модуль GameSummaryController.cs — описание игры.
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ZaryaWebSite.StorageProvider;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс GameSummaryController — описание игры.
// Зависимости: antiforgery — проверка защитного токена; services — получение зависимостей приложения.
[ApiController]
public sealed class GameSummaryController(IAntiforgery antiforgery, IServiceProvider services) : ControllerBase
{
    private readonly PublicationDbContext? database = services.GetService<PublicationDbContext>();

    // Public — выдаёт опубликованную версию ресурса (GET api/game/summary).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/game/summary")]
    public async Task<IActionResult> Public(CancellationToken cancellationToken)
    {
        if (database is null) return Unavailable();
        var row = await ReadAsync("P", cancellationToken);
        return row is null ? NotFound() : Ok(new { content = new { shortDescription = row.DraftDescription, tagline = row.DraftTagline } });
    }

    // Get — получает запрошенную запись (GET api/cms/game-summary).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/game-summary")]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (database is null) return Unavailable();
        var rows = await database.Database.SqlQuery<GameSummaryRow>($"""
            SELECT resource.EditVersion, draft.ShortDescription AS DraftDescription, draft.Tagline AS DraftTagline,
                   published.ShortDescription AS PublishedDescription, published.Tagline AS PublishedTagline
            FROM site.Resource AS resource
            LEFT JOIN site.GameSummary AS draft ON draft.ResourceId = resource.ResourceId AND draft.Slot = 'D'
            LEFT JOIN site.GameSummary AS published ON published.ResourceId = resource.ResourceId AND published.Slot = 'P'
            WHERE resource.Kind = 'gameSummary' AND resource.ResourceKey = N'main'
            """).SingleAsync(cancellationToken);
        Response.Headers.ETag = $"\"{rows.EditVersion}\""; Response.Headers.CacheControl = "no-store";
        return Ok(ToResponse(rows));
    }

    // Save — сохраняет внесённые изменения (PUT api/cms/game-summary/draft).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPut("api/cms/game-summary/draft")]
    public async Task<IActionResult> Save([FromBody] DraftRequest request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (database is null) return Unavailable();
        if (request.ShortDescription is { Length: > 2000 } || request.Tagline is { Length: > 300 }) return UnprocessableEntity(new { code = "content_too_long" });
        if (!Version(out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        var id = await ResourceId(cancellationToken);
        await EnsureSlot(id, "D", cancellationToken);
        var changed = await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE site.Resource SET EditVersion = EditVersion + 1 WHERE ResourceId = {id} AND EditVersion = {expected};
            """, cancellationToken);
        if (changed == 0) return StatusCode(412, new { code = "edit_version_stale" });
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE site.GameSummary SET ShortDescription = {request.ShortDescription}, Tagline = {request.Tagline}
              WHERE ResourceId = {id} AND Slot = 'D';
            IF @@ROWCOUNT = 0 INSERT site.GameSummary (ResourceId, Slot, ShortDescription, Tagline)
              VALUES ({id}, 'D', {request.ShortDescription}, {request.Tagline});
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return await Get(cancellationToken);
    }

    // Publish — выпускает подготовленную редакцию (POST api/cms/game-summary/publish).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/cms/game-summary/publish")]
    public async Task<IActionResult> Publish(CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (database is null) return Unavailable();
        if (!Version(out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        var id = await ResourceId(cancellationToken);
        var current = await database.Database.SqlQuery<GameSummaryRow>($"""
            SELECT resource.EditVersion, draft.ShortDescription AS DraftDescription, draft.Tagline AS DraftTagline,
                   published.ShortDescription AS PublishedDescription, published.Tagline AS PublishedTagline
            FROM site.Resource AS resource LEFT JOIN site.GameSummary AS draft ON draft.ResourceId = resource.ResourceId AND draft.Slot = 'D'
            LEFT JOIN site.GameSummary AS published ON published.ResourceId = resource.ResourceId AND published.Slot = 'P'
            WHERE resource.ResourceId = {id}
            """).SingleAsync(cancellationToken);
        if (current.EditVersion != expected) return StatusCode(412, new { code = "edit_version_stale" });
        if (string.IsNullOrWhiteSpace(current.DraftDescription)) return UnprocessableEntity(new { code = "draft_incomplete" });
        await EnsureSlot(id, "P", cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE site.GameSummary SET ShortDescription = {current.DraftDescription}, Tagline = {current.DraftTagline}
            WHERE ResourceId = {id} AND Slot = 'P';
            IF @@ROWCOUNT = 0 INSERT site.GameSummary (ResourceId, Slot, ShortDescription, Tagline)
              VALUES ({id}, 'P', {current.DraftDescription}, {current.DraftTagline});
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return await Get(cancellationToken);
    }

    // ReadAsync — читает значение из источника.
    // Вход: slot — Slot; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: GameSummaryRow? или null при отсутствии данных.
    private async Task<GameSummaryRow?> ReadAsync(string slot, CancellationToken cancellationToken) =>
        await database!.Database.SqlQuery<GameSummaryRow>($"""
            SELECT resource.EditVersion, content.ShortDescription AS DraftDescription, content.Tagline AS DraftTagline,
                   CAST(NULL AS nvarchar(4000)) AS PublishedDescription, CAST(NULL AS nvarchar(600)) AS PublishedTagline
            FROM site.Resource AS resource INNER JOIN site.GameSummary AS content ON content.ResourceId = resource.ResourceId AND content.Slot = {slot}
            WHERE resource.Kind = 'gameSummary' AND resource.ResourceKey = N'main'
            """).SingleOrDefaultAsync(cancellationToken);

    // ResourceId — определяет внутренний ключ ресурса.
    // Вход: token — маркер подтверждения.
    // Результат: long.
    private async Task<long> ResourceId(CancellationToken token) => await database!.Database.SqlQuery<long>($"SELECT ResourceId AS Value FROM site.Resource WHERE Kind = 'gameSummary' AND ResourceKey = N'main'").SingleAsync(token);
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
    // ToResponse — преобразует внутреннюю запись в контракт ответа.
    // Вход: row — строка выборки.
    // Результат: object.
    private static object ToResponse(GameSummaryRow row) => new { published = row.PublishedDescription is null ? null : new { shortDescription = row.PublishedDescription, tagline = row.PublishedTagline }, draft = row.DraftDescription is null ? null : new { shortDescription = row.DraftDescription, tagline = row.DraftTagline }, editVersion = row.EditVersion };
    // Запись DraftRequest — поля запроса (GameSummary).
    // Поля: ShortDescription, Tagline.
    public sealed record DraftRequest(string? ShortDescription, string? Tagline);
    // Запись GameSummaryRow — строка результата SQL (GameSummary).
    // Поля: EditVersion, DraftDescription, DraftTagline, PublishedDescription, PublishedTagline.
    private sealed record GameSummaryRow(long EditVersion, string? DraftDescription, string? DraftTagline, string? PublishedDescription, string? PublishedTagline);
}
