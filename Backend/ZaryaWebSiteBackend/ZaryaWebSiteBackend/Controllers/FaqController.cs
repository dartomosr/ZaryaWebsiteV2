// Модуль FaqController.cs — вопросы и ответы.
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ZaryaWebSite.StorageProvider;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс FaqController — вопросы и ответы.
// Зависимости: antiforgery — проверка защитного токена; services — получение зависимостей приложения.
[ApiController]
public sealed class FaqController(IAntiforgery antiforgery, IServiceProvider services) : ControllerBase
{
    private readonly PublicationDbContext? database = services.GetService<PublicationDbContext>();

    // Public — выдаёт опубликованную версию ресурса (GET api/faq).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/faq")]
    public async Task<IActionResult> Public(CancellationToken cancellationToken)
    {
        if (database is null) return Unavailable();
        var rows = await database.Database.SqlQuery<FaqPublicRow>($"""
            SELECT faqResource.ResourceKey AS Id, content.Question, content.AnswerMarkdown, entry.Position AS [Order]
            FROM site.Resource AS ordering
            INNER JOIN site.FaqOrderEntry AS entry ON entry.OrderResourceId = ordering.ResourceId AND entry.Slot = 'P'
            INNER JOIN site.FaqItem AS item ON item.ResourceId = entry.FaqId
            INNER JOIN site.Resource AS faqResource ON faqResource.ResourceId = item.ResourceId
            INNER JOIN site.FaqContent AS content ON content.ResourceId = item.ResourceId AND content.Slot = 'P'
            WHERE ordering.Kind = 'faqOrder' AND ordering.ResourceKey = N'main'
            ORDER BY entry.Position
            """).ToArrayAsync(cancellationToken);
        return Ok(new { items = rows.Select(row => new { row.Id, row.Question, row.AnswerMarkdown, order = row.Order }) });
    }

    // GetAll — получает все доступные записи (GET api/cms/faq).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/faq")]
    public async Task<IActionResult> GetAll(CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (database is null) return Unavailable();
        var rows = await database.Database.SqlQuery<FaqAdminRow>($"""
            SELECT resource.ResourceKey AS Id, item.PendingAction, resource.EditVersion,
                   pub.Question AS PublishedQuestion, pub.AnswerMarkdown AS PublishedAnswer,
                   draft.Question AS DraftQuestion, draft.AnswerMarkdown AS DraftAnswer,
                   COALESCE((SELECT TOP (1) entry.Position FROM site.FaqOrderEntry entry WHERE entry.FaqId = item.ResourceId AND entry.Slot = 'P' ORDER BY entry.Position), 0) AS PublishedOrder
            FROM site.Resource AS resource INNER JOIN site.FaqItem AS item ON item.ResourceId = resource.ResourceId
            LEFT JOIN site.FaqContent AS pub ON pub.ResourceId = resource.ResourceId AND pub.Slot = 'P'
            LEFT JOIN site.FaqContent AS draft ON draft.ResourceId = resource.ResourceId AND draft.Slot = 'D'
            WHERE resource.Kind = 'faqItem' ORDER BY resource.ResourceKey
            """).ToArrayAsync(cancellationToken);
        var orderResource = await database.Database.SqlQuery<OrderMeta>($"SELECT EditVersion, (SELECT COUNT_BIG(*) FROM site.FaqOrderEntry WHERE OrderResourceId = site.Resource.ResourceId AND Slot = 'D') AS DraftCount FROM site.Resource WHERE Kind = 'faqOrder' AND ResourceKey = N'main'")
            .SingleAsync(cancellationToken);
        var draftOrder = await database.Database.SqlQuery<string>($"""
            SELECT faqResource.ResourceKey AS Value FROM site.FaqOrderEntry AS entry INNER JOIN site.FaqItem AS item ON item.ResourceId = entry.FaqId
            INNER JOIN site.Resource AS faqResource ON faqResource.ResourceId = item.ResourceId
            INNER JOIN site.Resource AS ordering ON ordering.ResourceId = entry.OrderResourceId
            WHERE ordering.Kind = 'faqOrder' AND ordering.ResourceKey = N'main' AND entry.Slot = 'D' ORDER BY entry.Position
            """).ToArrayAsync(cancellationToken);
        Response.Headers.CacheControl = "no-store";
        return Ok(new { items = rows.Select(ToAdmin), orderDraft = orderResource.DraftCount == 0 ? null : draftOrder, orderEditVersion = orderResource.EditVersion });
    }

    // GetItem — получает элемент списка (GET api/cms/faq/items/{faqId}).
    // Вход: faqId — ключ для поиска faq; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/faq/items/{faqId}")]
    public async Task<IActionResult> GetItem(string faqId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (database is null) return Unavailable();
        var row = await GetAdminRow(faqId, cancellationToken);
        if (row is null) return NotFound();
        Response.Headers.ETag = $"\"{row.EditVersion}\""; Response.Headers.CacheControl = "no-store";
        return Ok(ToAdmin(row));
    }

    // Create — создаёт новую запись (POST api/cms/faq/items).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/cms/faq/items")]
    public async Task<IActionResult> Create([FromBody] FaqContentRequest request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (!await IsValidRequestAsync()) return Forbid();
        if (database is null) return Unavailable(); if (!Valid(request)) return UnprocessableEntity(new { code = "invalid_faq_content" });
        var id = Guid.NewGuid().ToString("N");
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT site.Resource (Kind, ResourceKey) VALUES ('faqItem', {id});
            DECLARE @rid bigint = SCOPE_IDENTITY();
            INSERT site.Snapshot (ResourceId, Slot) VALUES (@rid, 'D');
            INSERT site.FaqItem (ResourceId, PendingAction) VALUES (@rid, 'upsert');
            INSERT site.FaqContent (ResourceId, Slot, Question, AnswerMarkdown) VALUES (@rid, 'D', {request.Question}, {request.AnswerMarkdown});
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
        var row = await GetAdminRow(id, cancellationToken);
        Response.Headers.ETag = "\"1\""; Response.Headers.CacheControl = "no-store";
        return Created($"/api/cms/faq/items/{id}", ToAdmin(row!));
    }

    // SaveDraft — сохраняет черновик без изменения публичной версии.
    // Вход: faqId — ключ для поиска faq; request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPut("api/cms/faq/items/{faqId}/draft")]
    public Task<IActionResult> SaveDraft(string faqId, [FromBody] FaqContentRequest request, CancellationToken cancellationToken) => SaveOrStage(faqId, request, false, cancellationToken);

    // StageDelete — подготавливает удаление объекта (POST api/cms/faq/items/{faqId}/stage-delete).
    // Вход: faqId — ключ для поиска faq; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/cms/faq/items/{faqId}/stage-delete")]
    public Task<IActionResult> StageDelete(string faqId, CancellationToken cancellationToken) => SaveOrStage(faqId, null, true, cancellationToken);

    // PublishItem — публикует элемент списка (POST api/cms/faq/items/{faqId}/publish).
    // Вход: faqId — ключ для поиска faq; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/cms/faq/items/{faqId}/publish")]
    public async Task<IActionResult> PublishItem(string faqId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (!await IsValidRequestAsync()) return Forbid(); if (database is null) return Unavailable();
        if (!Version(out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        var row = await GetAdminRow(faqId, cancellationToken); if (row is null) return NotFound(); if (row.EditVersion != expected) return StatusCode(412, new { code = "edit_version_stale" });
        if (row.PendingAction == "delete")
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                DELETE entry FROM site.FaqOrderEntry AS entry WHERE entry.FaqId = (SELECT ResourceId FROM site.Resource WHERE Kind = 'faqItem' AND ResourceKey = {faqId});
                DELETE FROM site.FaqContent WHERE ResourceId = (SELECT ResourceId FROM site.Resource WHERE Kind = 'faqItem' AND ResourceKey = {faqId});
                UPDATE site.FaqItem SET PendingAction = NULL WHERE ResourceId = (SELECT ResourceId FROM site.Resource WHERE Kind = 'faqItem' AND ResourceKey = {faqId});
                """, cancellationToken);
            return NoContent();
        }
        if (string.IsNullOrWhiteSpace(row.DraftQuestion) || string.IsNullOrWhiteSpace(row.DraftAnswer)) return UnprocessableEntity(new { code = "draft_incomplete" });
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DECLARE @rid bigint = (SELECT ResourceId FROM site.Resource WHERE Kind = 'faqItem' AND ResourceKey = {faqId});
            IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = @rid AND Slot = 'P') INSERT site.Snapshot (ResourceId, Slot) VALUES (@rid, 'P');
            UPDATE site.FaqContent SET Question = {row.DraftQuestion}, AnswerMarkdown = {row.DraftAnswer} WHERE ResourceId = @rid AND Slot = 'P';
            IF @@ROWCOUNT = 0 INSERT site.FaqContent (ResourceId, Slot, Question, AnswerMarkdown) VALUES (@rid, 'P', {row.DraftQuestion}, {row.DraftAnswer});
            UPDATE site.FaqItem SET PendingAction = NULL WHERE ResourceId = @rid;
            """, cancellationToken);
        return NoContent();
    }

    // SaveOrder — сохраняет порядок элементов (PUT api/cms/faq/order/draft).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPut("api/cms/faq/order/draft")]
    public async Task<IActionResult> SaveOrder([FromBody] FaqOrderRequest request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (!await IsValidRequestAsync()) return Forbid(); if (database is null) return Unavailable();
        if (!Version(out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        if (request.ItemIds.Distinct(StringComparer.Ordinal).Count() != request.ItemIds.Length) return UnprocessableEntity(new { code = "duplicate_faq_id" });
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        var rid = await OrderResource(cancellationToken);
        var version = await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE site.Resource SET EditVersion = EditVersion + 1 WHERE ResourceId = {rid} AND EditVersion = {expected}", cancellationToken);
        if (version == 0) return StatusCode(412, new { code = "edit_version_stale" });
        await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM site.FaqOrderEntry WHERE OrderResourceId = {rid} AND Slot = 'D'", cancellationToken);
        for (var i = 0; i < request.ItemIds.Length; i++)
        {
            var id = request.ItemIds[i];
            var inserted = await database.Database.ExecuteSqlInterpolatedAsync($"""
                INSERT site.FaqOrderEntry (OrderResourceId, Slot, FaqId, Position)
                SELECT {rid}, 'D', resource.ResourceId, {i} FROM site.Resource AS resource INNER JOIN site.FaqItem AS item ON item.ResourceId = resource.ResourceId
                WHERE resource.Kind = 'faqItem' AND resource.ResourceKey = {id} AND (item.PendingAction IS NULL OR item.PendingAction <> 'delete');
                """, cancellationToken);
            if (inserted == 0) return NotFound(new { code = "faq_item_not_found" });
        }
        await tx.CommitAsync(cancellationToken);
        return await GetAll(cancellationToken);
    }

    // PublishOrder — публикует порядок элементов (POST api/cms/faq/order/publish).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/cms/faq/order/publish")]
    public async Task<IActionResult> PublishOrder(CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (!await IsValidRequestAsync()) return Forbid(); if (database is null) return Unavailable();
        if (!Version(out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        var rid = await OrderResource(cancellationToken);
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        var current = await database.Database.SqlQuery<long>($"SELECT EditVersion AS Value FROM site.Resource WHERE ResourceId = {rid}").SingleAsync(cancellationToken);
        if (current != expected) return StatusCode(412, new { code = "edit_version_stale" });
        var pendingCount = await database.Database.SqlQuery<long>($"SELECT COUNT_BIG(*) AS Value FROM site.FaqItem WHERE PendingAction = 'upsert' AND ResourceId NOT IN (SELECT FaqId FROM site.FaqOrderEntry WHERE OrderResourceId = {rid} AND Slot = 'D')").SingleAsync(cancellationToken);
        if (pendingCount > 0) return Conflict(new { code = "faq_order_incomplete" });
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM site.FaqOrderEntry WHERE OrderResourceId = {rid} AND Slot = 'P';
            INSERT site.FaqOrderEntry (OrderResourceId, Slot, FaqId, Position)
            SELECT OrderResourceId, 'P', FaqId, Position FROM site.FaqOrderEntry WHERE OrderResourceId = {rid} AND Slot = 'D';
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return NoContent();
    }

    // SaveOrStage — сохраняет редакцию либо подготавливает её к выпуску.
    // Вход: faqId — ключ для поиска faq; request — данные обрабатываемого запроса; delete — Delete; token — маркер подтверждения.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private async Task<IActionResult> SaveOrStage(string faqId, FaqContentRequest? request, bool delete, CancellationToken token)
    {
        if (!CanEdit()) return Forbid(); if (!await IsValidRequestAsync()) return Forbid(); if (database is null) return Unavailable();
        if (!delete && (request is null || !Valid(request))) return UnprocessableEntity(new { code = "invalid_faq_content" });
        if (!Version(out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        var row = await GetAdminRow(faqId, token); if (row is null) return NotFound(); if (row.EditVersion != expected) return StatusCode(412, new { code = "edit_version_stale" });
        var rid = await database.Database.SqlQuery<long>($"SELECT ResourceId AS Value FROM site.Resource WHERE Kind = 'faqItem' AND ResourceKey = {faqId}").SingleAsync(token);
        await using var tx = await database.Database.BeginTransactionAsync(token);
        var updated = await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE site.Resource SET EditVersion = EditVersion + 1 WHERE ResourceId = {rid} AND EditVersion = {expected}", token);
        if (updated == 0) return StatusCode(412, new { code = "edit_version_stale" });
        await database.Database.ExecuteSqlInterpolatedAsync($"IF NOT EXISTS (SELECT 1 FROM site.Snapshot WHERE ResourceId = {rid} AND Slot = 'D') INSERT site.Snapshot (ResourceId, Slot) VALUES ({rid}, 'D')", token);
        if (delete) await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE site.FaqItem SET PendingAction = 'delete' WHERE ResourceId = {rid}", token);
        else
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"UPDATE site.FaqItem SET PendingAction = 'upsert' WHERE ResourceId = {rid}", token);
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE site.FaqContent SET Question = {request!.Question}, AnswerMarkdown = {request.AnswerMarkdown} WHERE ResourceId = {rid} AND Slot = 'D';
                IF @@ROWCOUNT = 0 INSERT site.FaqContent (ResourceId, Slot, Question, AnswerMarkdown) VALUES ({rid}, 'D', {request.Question}, {request.AnswerMarkdown});
                """, token);
        }
        await tx.CommitAsync(token);
        var result = await GetAdminRow(faqId, token); Response.Headers.ETag = $"\"{result!.EditVersion}\""; Response.Headers.CacheControl = "no-store";
        return Ok(ToAdmin(result));
    }

    // GetAdminRow — получает строку панели управления.
    // Вход: id — ключ искомого объекта; token — маркер подтверждения.
    // Результат: FaqAdminRow? или null при отсутствии данных.
    private async Task<FaqAdminRow?> GetAdminRow(string id, CancellationToken token) => await database!.Database.SqlQuery<FaqAdminRow>($"""
        SELECT resource.ResourceKey AS Id, item.PendingAction, resource.EditVersion, pub.Question AS PublishedQuestion, pub.AnswerMarkdown AS PublishedAnswer,
               draft.Question AS DraftQuestion, draft.AnswerMarkdown AS DraftAnswer,
               COALESCE((SELECT TOP (1) entry.Position FROM site.FaqOrderEntry entry WHERE entry.FaqId = item.ResourceId AND entry.Slot = 'P' ORDER BY entry.Position), 0) AS PublishedOrder
        FROM site.Resource AS resource INNER JOIN site.FaqItem AS item ON item.ResourceId = resource.ResourceId
        LEFT JOIN site.FaqContent AS pub ON pub.ResourceId = resource.ResourceId AND pub.Slot = 'P'
        LEFT JOIN site.FaqContent AS draft ON draft.ResourceId = resource.ResourceId AND draft.Slot = 'D'
        WHERE resource.Kind = 'faqItem' AND resource.ResourceKey = {id}
        """).SingleOrDefaultAsync(token);
    // OrderResource — определяет ресурс порядка отображения.
    // Вход: token — маркер подтверждения.
    // Результат: long.
    private async Task<long> OrderResource(CancellationToken token) => await database!.Database.SqlQuery<long>($"SELECT ResourceId AS Value FROM site.Resource WHERE Kind = 'faqOrder' AND ResourceKey = N'main'").SingleAsync(token);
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
    // Вход: request — данные обрабатываемого запроса.
    // Результат: true при выполнении условия, иначе false.
    private static bool Valid(FaqContentRequest request) => !string.IsNullOrWhiteSpace(request.Question) && request.Question.Length <= 500 && !string.IsNullOrWhiteSpace(request.AnswerMarkdown) && request.AnswerMarkdown.Length <= 30000;
    // ToAdmin — собирает представление для администратора.
    // Вход: row — строка выборки.
    // Результат: object.
    private static object ToAdmin(FaqAdminRow row) => new { row.Id, published = row.PublishedQuestion is null ? null : new { id = row.Id, question = row.PublishedQuestion, answerMarkdown = row.PublishedAnswer, order = row.PublishedOrder }, draft = row.DraftQuestion is null && row.DraftAnswer is null ? null : new { question = row.DraftQuestion, answerMarkdown = row.DraftAnswer }, row.PendingAction, row.EditVersion };
    // Запись FaqContentRequest — поля запроса (Faq).
    // Поля: Question, AnswerMarkdown.
    public sealed record FaqContentRequest(string? Question, string? AnswerMarkdown);
    // Запись FaqOrderRequest — поля запроса (Faq).
    // Поля: ItemIds.
    public sealed record FaqOrderRequest(string[] ItemIds);
    // Запись FaqPublicRow — строка результата SQL (Faq).
    // Поля: Id, Question, AnswerMarkdown, Order.
    private sealed record FaqPublicRow(string Id, string Question, string AnswerMarkdown, int Order);
    // Запись FaqAdminRow — строка результата SQL (Faq).
    // Поля: Id, PendingAction, EditVersion, PublishedQuestion, PublishedAnswer, DraftQuestion, DraftAnswer, PublishedOrder.
    private sealed record FaqAdminRow(string Id, string? PendingAction, long EditVersion, string? PublishedQuestion, string? PublishedAnswer, string? DraftQuestion, string? DraftAnswer, int PublishedOrder);
    // Запись OrderMeta — данные для обмена (Faq).
    // Поля: EditVersion, DraftCount.
    private sealed record OrderMeta(long EditVersion, long DraftCount);
}
