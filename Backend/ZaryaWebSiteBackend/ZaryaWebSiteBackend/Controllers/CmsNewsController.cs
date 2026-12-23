// Модуль CmsNewsController.cs — редактирование новостей в CMS.
using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс CmsNewsController — редактирование новостей в CMS.
// Зависимости: antiforgery — проверка защитного токена; services — получение зависимостей приложения; configuration — настройки приложения.
[ApiController]
[Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
public sealed class CmsNewsController(IAntiforgery antiforgery, IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly SqlWebsiteFeatures? store = services.GetService<SqlWebsiteFeatures>();

    // List — загружает список с заданными ограничениями (GET api/cms/news).
    // Вход: status — состояние или код ответа; page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/cms/news")]
    public async Task<IActionResult> List(string status = "all", int page = 1, int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (status is not ("all" or "draft" or "published" or "scheduled" or "unpublished" or "trashed") ||
            page < 1 || pageSize is < 1 or > 50) return BadRequest(new { code = "invalid_query" });
        var rows = await store.ListCmsNewsAsync(status, page, pageSize, cancellationToken);
        var items = rows.Take(pageSize).Select(ToRecord).ToArray();
        Response.Headers.CacheControl = "no-store";
        return Ok(new { items, page, pageSize, nextPage = rows.Length > pageSize ? page + 1 : (int?)null });
    }

    // Get — получает запрошенную запись (GET api/cms/news/{newsId}).
    // Вход: newsId — ключ новости; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/cms/news/{newsId}")]
    public async Task<IActionResult> Get(string newsId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        var row = await store.GetCmsNewsAsync(newsId, cancellationToken);
        if (row is null) return NotFound();
        Response.Headers.ETag = $"\"{row.EditVersion}\"";
        Response.Headers.CacheControl = "no-store";
        return Ok(ToRecord(row));
    }
    // Create — создаёт новую запись (POST api/cms/news).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/cms/news")]
    public async Task<IActionResult> Create([FromBody] NewsDraft request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (!Valid(request, out var validationError)) return UnprocessableEntity(new { code = validationError });
        try
        {
            var actorId = await GetUserIdAsync(cancellationToken);
            var result = await store.SaveNewsDraftAsync(actorId, null, null, request.Title?.Trim() ?? "", request.Summary?.Trim() ?? "",
                request.BodyMarkdown?.Trim() ?? "", request.CoverMediaId, request.CoverAlt, request.CoverCaption, cancellationToken);
            Response.Headers.ETag = $"\"{result.EditVersion}\"";
            Response.Headers.CacheControl = "no-store";
            return Created($"/api/cms/news/{result.Id}", Record(result.Id, request, result.EditVersion));
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (SqlException error) { return MapSqlError(error); }
    }

    // SaveDraft — сохраняет черновик без изменения публичной версии.
    // Вход: newsId — ключ новости; request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPut("api/cms/news/{newsId}/draft")]
    public async Task<IActionResult> SaveDraft(string newsId, [FromBody] NewsDraft request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (!Valid(request, out var validationError)) return UnprocessableEntity(new { code = validationError });
        if (!TryExpectedVersion(Request.Headers.IfMatch, out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        try
        {
            var actorId = await GetUserIdAsync(cancellationToken);
            var result = await store.SaveNewsDraftAsync(actorId, newsId, expected, request.Title?.Trim() ?? "", request.Summary?.Trim() ?? "",
                request.BodyMarkdown?.Trim() ?? "", request.CoverMediaId, request.CoverAlt, request.CoverCaption, cancellationToken);
            Response.Headers.ETag = $"\"{result.EditVersion}\"";
            Response.Headers.CacheControl = "no-store";
            return Ok(Record(result.Id, request, result.EditVersion));
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (SqlException error) { return MapSqlError(error); }
    }

    // Trash — перемещает запись в корзину (DELETE api/cms/news/{newsId}).
    // Вход: newsId — ключ новости; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpDelete("api/cms/news/{newsId}")]
    public Task<IActionResult> Trash(string newsId, CancellationToken cancellationToken) => ChangeState(newsId, "trash", cancellationToken);
    // DiscardDraft — отбрасывает неопубликованные изменения (DELETE api/cms/news/{newsId}/draft).
    // Вход: newsId — ключ новости; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpDelete("api/cms/news/{newsId}/draft")]
    public Task<IActionResult> DiscardDraft(string newsId, CancellationToken cancellationToken) => ChangeState(newsId, "discard", cancellationToken);
    // Restore — восстанавливает сохранённое состояние (POST api/cms/news/{newsId}/restore).
    // Вход: newsId — ключ новости; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/cms/news/{newsId}/restore")]
    public Task<IActionResult> Restore(string newsId, CancellationToken cancellationToken) => ChangeState(newsId, "restore", cancellationToken);
    // Unpublish — снимает материал с публикации (POST api/cms/news/{newsId}/unpublish).
    // Вход: newsId — ключ новости; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/cms/news/{newsId}/unpublish")]
    public Task<IActionResult> Unpublish(string newsId, CancellationToken cancellationToken) => ChangeState(newsId, "unpublish", cancellationToken);
    // Unschedule — отменяет выпуск по расписанию (POST api/cms/news/{newsId}/unschedule).
    // Вход: newsId — ключ новости; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/cms/news/{newsId}/unschedule")]
    public Task<IActionResult> Unschedule(string newsId, CancellationToken cancellationToken) => ChangeState(newsId, "unschedule", cancellationToken);
    // PermanentlyDelete — окончательно удаляет запись из корзины (POST api/cms/news/{newsId}/permanent-delete).
    // Вход: newsId — ключ новости; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/cms/news/{newsId}/permanent-delete")]
    public Task<IActionResult> PermanentlyDelete(string newsId, CancellationToken cancellationToken) => PermanentlyDeleteCore(newsId, cancellationToken);
    // ListRevisions — выбирает список редакции (GET api/cms/news/{newsId}/revisions).
    // Вход: newsId — ключ новости; page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/cms/news/{newsId}/revisions")]
    public async Task<IActionResult> ListRevisions(string newsId, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default)
    {
        if (!CanEdit()) return Forbid(); if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (page < 1 || pageSize is < 1 or > 50) return BadRequest(new { code = "invalid_pagination" });
        var rows = await store.ListMaterialRevisionsAsync("news", newsId, page, pageSize, cancellationToken); if (rows is null) return NotFound();
        Response.Headers.CacheControl = "no-store"; return Ok(new { items = rows.Take(pageSize), page, pageSize, nextPage = rows.Length > pageSize ? page + 1 : (int?)null });
    }
    // GetRevision — получает редакцию (GET api/cms/news/{newsId}/revisions/{revisionId}).
    // Вход: newsId — ключ новости; revisionId — ключ для поиска revision; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/cms/news/{newsId}/revisions/{revisionId}")]
    public async Task<IActionResult> GetRevision(string newsId, string revisionId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        var revision = await store.GetMaterialRevisionAsync("news", newsId, revisionId, cancellationToken);
        if (revision is null) return NotFound(); Response.Headers.CacheControl = "no-store"; return Ok(revision);
    }
    // CompareRevisions — сопоставляет две редакции и выделяет изменённые поля (GET api/cms/news/{newsId}/revision-diff).
    // Вход: newsId — ключ новости; fromRevisionId — ключ для поиска fromRevision; toRevisionId — ключ для поиска toRevision; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/cms/news/{newsId}/revision-diff")]
    public async Task<IActionResult> CompareRevisions(string newsId, [FromQuery] string fromRevisionId,
        [FromQuery] string toRevisionId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (string.IsNullOrWhiteSpace(fromRevisionId) || string.IsNullOrWhiteSpace(toRevisionId)) return BadRequest(new { code = "invalid_revision_ids" });
        var result = await store.CompareMaterialRevisionsAsync("news", newsId, fromRevisionId, toRevisionId, cancellationToken);
        if (result is null) return NotFound();
        Response.Headers.CacheControl = "no-store";
        return Ok(result);
    }
    // RestoreRevision — восстанавливает редакцию (POST api/cms/news/{newsId}/revisions/{revisionId}/restore).
    // Вход: newsId — ключ новости; revisionId — ключ для поиска revision; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/cms/news/{newsId}/revisions/{revisionId}/restore")]
    public async Task<IActionResult> RestoreRevision(string newsId, string revisionId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (!await IsValidRequestAsync()) return Forbid(); if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (!TryExpectedVersion(Request.Headers.IfMatch, out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        try { var version = await store.RestoreMaterialRevisionAsync("news", newsId, revisionId, await GetUserIdAsync(cancellationToken), expected, cancellationToken); var row = await store.GetCmsNewsAsync(newsId, cancellationToken); Response.Headers.ETag = $"\"{version}\""; return Ok(row is null ? null : ToRecord(row)); }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // SetCommentsEnabled — открывает или закрывает обсуждение материала.
    // Вход: newsId — ключ новости; request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPatch("api/cms/news/{newsId}/comments-settings")]
    public async Task<IActionResult> SetCommentsEnabled(string newsId, [FromBody] CommentsSettingsRequest request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (!TryExpectedVersion(Request.Headers.IfMatch, out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        try
        {
            var version = await store.SetCommentsEnabledAsync("news", newsId, expected, request.Enabled, cancellationToken);
            var row = await store.GetCmsNewsAsync(newsId, cancellationToken);
            Response.Headers.ETag = $"\"{version}\""; Response.Headers.CacheControl = "no-store";
            return Ok(row is null ? null : ToRecord(row));
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // ChangeState — выполняет переход материала между состояниями.
    // Вход: id — ключ искомого объекта; action — выбранное действие; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private async Task<IActionResult> ChangeState(string id, string action, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (!TryExpectedVersion(Request.Headers.IfMatch, out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        try
        {
            var version = await store.ChangeMaterialStateAsync("news", id, expected, action, cancellationToken);
            Response.Headers.ETag = $"\"{version}\""; Response.Headers.CacheControl = "no-store";
            return Ok(new { id, editVersion = version });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // PermanentlyDeleteCore — удаляет объект и его зависимости без помещения в корзину.
    // Вход: id — ключ искомого объекта; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private async Task<IActionResult> PermanentlyDeleteCore(string id, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid(); if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (!TryExpectedVersion(Request.Headers.IfMatch, out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        try { await store.PermanentlyDeleteMaterialAsync("news", id, expected, cancellationToken); return NoContent(); }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // Publish — выпускает подготовленную редакцию (POST api/cms/news/{newsId}/publish).
    // Вход: newsId — ключ новости; request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/cms/news/{newsId}/publish")]
    public async Task<IActionResult> Publish(string newsId, [FromBody] PublishRequest request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (!TryExpectedVersion(Request.Headers.IfMatch, out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        try
        {
            if (request.Mode == "schedule")
            {
                if (request.ScheduledAt is null) return UnprocessableEntity(new { code = "scheduled_at_required" });
                var scheduledVersion = await store.ScheduleMaterialAsync("news", newsId, await GetUserIdAsync(cancellationToken), expected, request.ScheduledAt.Value, cancellationToken);
                var scheduled = await store.GetCmsNewsAsync(newsId, cancellationToken);
                Response.Headers.ETag = $"\"{scheduledVersion}\""; Response.Headers.CacheControl = "no-store";
                return Ok(scheduled is null ? null : ToRecord(scheduled));
            }
            if (request.Mode != "now" || request.ScheduledAt is not null) return UnprocessableEntity(new { code = "invalid_publish_mode" });
            var version = await store.PublishNewsAsync(newsId, await GetUserIdAsync(cancellationToken), expected, cancellationToken);
            Response.Headers.ETag = $"\"{version}\"";
            Response.Headers.CacheControl = "no-store";
            var published = await store.GetCmsNewsAsync(newsId, cancellationToken);
            return Ok(published is null ? null : ToRecord(published));
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (SqlException error) { return MapSqlError(error); }
    }

    // CanEdit — проверяет право редактирования материала.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private bool CanEdit() => SessionSnapshot.ReadProfile(User)?.Role is "admin" or "owner";

    // GetUserIdAsync — определяет внутренний ключ текущего пользователя.
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
    private async Task<long> GetUserIdAsync(CancellationToken cancellationToken)
    {
        var profile = SessionSnapshot.ReadProfile(User) ?? throw new UnauthorizedAccessException();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/')
            ?? throw new InvalidOperationException("Keycloak issuer is not configured.");
        return await store!.EnsureAccountAsync(issuer, profile.Id, profile.Role, profile.DisplayName, cancellationToken);
    }

    // IsValidRequestAsync — проверяет защитный токен запроса.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> IsValidRequestAsync()
    {
        if (Request.Headers.TryGetValue("Origin", out var origin) &&
            !string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) return false;
        return await antiforgery.IsRequestValidAsync(HttpContext);
    }

    // Valid — проверяет допустимость переданных данных.
    // Вход: request — данные обрабатываемого запроса; error — причина сбоя.
    // Результат: true при выполнении условия, иначе false.
    private static bool Valid(NewsDraft request, out string? error)
    {
        if (request.Title?.Length > 200 || request.Summary?.Length > 1000 || request.BodyMarkdown?.Length > 100000)
        { error = "content_too_long"; return false; }
        error = null;
        return true;
    }

    // TryExpectedVersion — извлекает версию для защиты от одновременной правки.
    // Вход: header — значение заголовка; value — проверяемое значение; status — состояние или код ответа.
    // Результат: true при выполнении условия, иначе false.
    private static bool TryExpectedVersion(string? header, out long value, out int status)
    {
        value = 0;
        status = 400;
        if (string.IsNullOrWhiteSpace(header)) { status = 428; return false; }
        return header.Length > 2 && header[0] == '\"' && header[^1] == '\"' &&
            long.TryParse(header.AsSpan(1, header.Length - 2), out value) && value > 0;
    }

    // MapSqlError — преобразует ошибку SQL в ответ контроллера.
    // Вход: error — причина сбоя.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private static IActionResult MapSqlError(SqlException error) => error.Number switch
    {
        51220 => new ObjectResult(new { code = "cover_media_not_found" }) { StatusCode = 422 },
        51222 => new NotFoundObjectResult(new { code = "news_not_found" }),
        51224 => new ObjectResult(new { code = "edit_version_stale" }) { StatusCode = 412 },
        51225 => new ConflictObjectResult(new { code = "news_trashed" }),
        51226 => new UnprocessableEntityObjectResult(new { code = "draft_incomplete" }),
        _ => new ObjectResult(new { code = "database_operation_failed" }) { StatusCode = 500 }
    };

    // Record — проверяет структуру полученного объекта.
    // Вход: id — ключ искомого объекта; content — данные материала; version — номер версии.
    // Результат: object.
    private static object Record(string id, NewsDraft content, long version) => new
    {
        id,
        status = "draft",
        draft = DraftRecord(content.Title, content.Summary, content.BodyMarkdown,
            content.CoverMediaId, content.CoverAlt, content.CoverCaption),
        published = (object?)null,
        scheduledAt = (DateTimeOffset?)null,
        editVersion = version,
        commentsEnabled = true
    };

    // ToRecord — формирует представление запись для клиента.
    // Вход: row — строка выборки.
    // Результат: object.
    private static object ToRecord(FeatureCmsNews row)
    {
        object? draft = row.DraftTitle is null && row.DraftSummary is null && row.DraftBody is null
            ? null
            : DraftRecord(row.DraftTitle, row.DraftSummary, row.DraftBody,
                row.DraftCoverId, row.DraftCoverAlt, row.DraftCoverCaption);
        object? published = null;
        if (row.PublishedTitle is not null)
        {
            var publishedContent = new Dictionary<string, object?>
            {
                ["title"] = row.PublishedTitle,
                ["summary"] = row.PublishedSummary,
                ["bodyMarkdown"] = row.PublishedBody,
                ["coverUrl"] = row.PublishedCoverId is null
                    ? null
                    : $"/api/images/{Uri.EscapeDataString(row.PublishedCoverId)}",
                ["publishedAt"] = row.PublishedAt
            };
            if (!string.IsNullOrWhiteSpace(row.PublishedCoverAlt)) publishedContent["coverAlt"] = row.PublishedCoverAlt;
            if (!string.IsNullOrWhiteSpace(row.PublishedCoverCaption)) publishedContent["coverCaption"] = row.PublishedCoverCaption;
            published = publishedContent;
        }
        return new { row.Id, row.Status, draft, published, scheduledAt = row.ScheduledAt,
            row.EditVersion, row.CommentsEnabled };
    }

    // DraftRecord — собирает данные текущего черновика.
    // Вход: title — заголовок материала; summary — краткое содержание; bodyMarkdown — Body Markdown; coverMediaId — ключ для поиска coverMedia; coverAlt — обложку Alt; coverCaption — обложку Caption.
    // Результат: object.
    private static object DraftRecord(string? title, string? summary, string? bodyMarkdown,
        string? coverMediaId, string? coverAlt, string? coverCaption)
    {
        var draft = new Dictionary<string, object?>
        {
            ["title"] = title,
            ["summary"] = summary,
            ["bodyMarkdown"] = bodyMarkdown,
            ["coverMediaId"] = coverMediaId
        };
        if (coverAlt is not null) draft["coverAlt"] = coverAlt;
        if (coverCaption is not null) draft["coverCaption"] = coverCaption;
        return draft;
    }

    // Запись NewsDraft — данные для обмена (CmsNews).
    // Поля: Title, Summary, BodyMarkdown, CoverMediaId, CoverAlt, CoverCaption.
    public sealed record NewsDraft([param: StringLength(200)] string? Title,
        [param: StringLength(1000)] string? Summary, [param: StringLength(100000)] string? BodyMarkdown,
        [param: StringLength(128)] string? CoverMediaId, string? CoverAlt, string? CoverCaption);
    // Запись PublishRequest — поля запроса (CmsNews).
    // Поля: Mode, ScheduledAt.
    public sealed record PublishRequest([param: Required] string Mode, DateTimeOffset? ScheduledAt);
    // Запись CommentsSettingsRequest — поля запроса (CmsNews).
    // Поля: Enabled.
    public sealed record CommentsSettingsRequest(bool Enabled);
}
