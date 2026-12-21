using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

[ApiController]
[Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
public sealed class CmsNewsController(IAntiforgery antiforgery, IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly SqlWebsiteFeatures? store = services.GetService<SqlWebsiteFeatures>();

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

    [HttpPatch("api/cms/news/{newsId}/draft")]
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

    [HttpPost("api/cms/news/{newsId}/publish")]
    public async Task<IActionResult> Publish(string newsId, [FromBody] PublishRequest request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (request.Mode != "now" || request.ScheduledAt is not null)
            return UnprocessableEntity(new { code = "scheduled_publication_not_supported" });
        if (!TryExpectedVersion(Request.Headers.IfMatch, out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        try
        {
            var version = await store.PublishNewsAsync(newsId, await GetUserIdAsync(cancellationToken), expected, cancellationToken);
            Response.Headers.ETag = $"\"{version}\"";
            Response.Headers.CacheControl = "no-store";
            return Ok(new { id = newsId, status = "published", editVersion = version });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (SqlException error) { return MapSqlError(error); }
    }

    private bool CanEdit() => SessionSnapshot.ReadProfile(User)?.Role is "admin" or "owner";

    private async Task<long> GetUserIdAsync(CancellationToken cancellationToken)
    {
        var profile = SessionSnapshot.ReadProfile(User) ?? throw new UnauthorizedAccessException();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/')
            ?? throw new InvalidOperationException("Keycloak issuer is not configured.");
        return await store!.EnsureAccountAsync(issuer, profile.Id, profile.Role, profile.DisplayName, cancellationToken);
    }

    private async Task<bool> IsValidRequestAsync()
    {
        if (Request.Headers.TryGetValue("Origin", out var origin) &&
            !string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) return false;
        return await antiforgery.IsRequestValidAsync(HttpContext);
    }

    private static bool Valid(NewsDraft request, out string? error)
    {
        if (request.Title?.Length > 200 || request.Summary?.Length > 1000 || request.BodyMarkdown?.Length > 100000)
        { error = "content_too_long"; return false; }
        error = null;
        return true;
    }

    private static bool TryExpectedVersion(string? header, out long value, out int status)
    {
        value = 0;
        status = 400;
        if (string.IsNullOrWhiteSpace(header)) { status = 428; return false; }
        return header.Length > 2 && header[0] == '\"' && header[^1] == '\"' &&
            long.TryParse(header.AsSpan(1, header.Length - 2), out value) && value > 0;
    }

    private static IActionResult MapSqlError(SqlException error) => error.Number switch
    {
        51220 => new ObjectResult(new { code = "cover_media_not_found" }) { StatusCode = 422 },
        51222 => new NotFoundObjectResult(new { code = "news_not_found" }),
        51224 => new ObjectResult(new { code = "edit_version_stale" }) { StatusCode = 412 },
        51225 => new ConflictObjectResult(new { code = "news_trashed" }),
        51226 => new UnprocessableEntityObjectResult(new { code = "draft_incomplete" }),
        _ => new ObjectResult(new { code = "database_operation_failed" }) { StatusCode = 500 }
    };

    private static object Record(string id, NewsDraft content, long version) => new
    {
        id,
        status = "draft",
        draft = new { title = content.Title, summary = content.Summary, bodyMarkdown = content.BodyMarkdown,
            coverMediaId = content.CoverMediaId, coverAlt = content.CoverAlt, coverCaption = content.CoverCaption },
        published = (object?)null,
        scheduledAt = (DateTimeOffset?)null,
        editVersion = version,
        commentsEnabled = true
    };

    private static object ToRecord(FeatureCmsNews row)
    {
        object? draft = row.DraftTitle is null && row.DraftSummary is null && row.DraftBody is null
            ? null
            : new { title = row.DraftTitle, summary = row.DraftSummary, bodyMarkdown = row.DraftBody,
                coverMediaId = row.DraftCoverId, coverAlt = row.DraftCoverAlt, coverCaption = row.DraftCoverCaption };
        object? published = row.PublishedTitle is null ? null : new
        {
            title = row.PublishedTitle, summary = row.PublishedSummary, bodyMarkdown = row.PublishedBody,
            coverMediaId = row.PublishedCoverId, coverAlt = row.PublishedCoverAlt, coverCaption = row.PublishedCoverCaption,
            publishedAt = row.PublishedAt
        };
        return new { row.Id, row.Status, draft, published, scheduledAt = row.ScheduledAt,
            row.EditVersion, row.CommentsEnabled };
    }

    public sealed record NewsDraft([property: StringLength(200)] string? Title,
        [property: StringLength(1000)] string? Summary, [property: StringLength(100000)] string? BodyMarkdown,
        [property: StringLength(128)] string? CoverMediaId, string? CoverAlt, string? CoverCaption);
    public sealed record PublishRequest([property: Required] string Mode, DateTimeOffset? ScheduledAt);
}
