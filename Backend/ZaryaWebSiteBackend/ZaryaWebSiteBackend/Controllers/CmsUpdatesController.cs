using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

[ApiController]
[Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
public sealed class CmsUpdatesController(IAntiforgery antiforgery, IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly SqlWebsiteFeatures? store = services.GetService<SqlWebsiteFeatures>();

    [HttpGet("api/cms/updates")]
    public async Task<IActionResult> List(string status = "all", int page = 1, int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (status is not ("all" or "draft" or "published" or "scheduled" or "unpublished" or "trashed") ||
            page < 1 || pageSize is < 1 or > 50) return BadRequest(new { code = "invalid_query" });
        var rows = await store.ListCmsUpdatesAsync(status, page, pageSize, cancellationToken);
        Response.Headers.CacheControl = "no-store";
        return Ok(new { items = rows.Take(pageSize), page, pageSize, nextPage = rows.Length > pageSize ? page + 1 : (int?)null });
    }

    [HttpGet("api/cms/updates/{updateId}")]
    public async Task<IActionResult> Get(string updateId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        var record = await store.GetCmsUpdateAsync(updateId, cancellationToken);
        if (record is null) return NotFound();
        Response.Headers.CacheControl = "no-store";
        return Ok(record);
    }
    [HttpPost("api/cms/updates")]
    public async Task<IActionResult> Create([FromBody] UpdateDraft request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (!Validate(request, out var validationError)) return UnprocessableEntity(new { code = validationError });
        var result = await store.SaveUpdateDraftAsync(await GetUserIdAsync(cancellationToken), null, null,
            request.Title?.Trim() ?? "", request.Summary?.Trim() ?? "", request.CoverMediaId,
            request.Version?.Trim(), request.ReleaseDate, Sections(request), cancellationToken);
        Response.Headers.ETag = $"\"{result.EditVersion}\"";
        Response.Headers.CacheControl = "no-store";
        return Created($"/api/cms/updates/{result.Id}", Record(result.Id, request, result.EditVersion));
    }

    [HttpPatch("api/cms/updates/{updateId}/draft")]
    public async Task<IActionResult> SaveDraft(string updateId, [FromBody] UpdateDraft request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (!Validate(request, out var validationError)) return UnprocessableEntity(new { code = validationError });
        if (!TryExpectedVersion(Request.Headers.IfMatch, out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        try
        {
            var result = await store.SaveUpdateDraftAsync(await GetUserIdAsync(cancellationToken), updateId, expected,
                request.Title?.Trim() ?? "", request.Summary?.Trim() ?? "", request.CoverMediaId,
                request.Version?.Trim(), request.ReleaseDate, Sections(request), cancellationToken);
            Response.Headers.ETag = $"\"{result.EditVersion}\"";
            Response.Headers.CacheControl = "no-store";
            return Ok(Record(result.Id, request, result.EditVersion));
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    [HttpPost("api/cms/updates/{updateId}/publish")]
    public async Task<IActionResult> Publish(string updateId, [FromBody] PublishRequest request, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (request.Mode != "now" || request.ScheduledAt is not null)
            return UnprocessableEntity(new { code = "scheduled_publication_not_supported" });
        if (!TryExpectedVersion(Request.Headers.IfMatch, out var expected, out var status)) return StatusCode(status, new { code = "invalid_if_match" });
        try
        {
            var version = await store.PublishUpdateAsync(updateId, await GetUserIdAsync(cancellationToken), expected, cancellationToken);
            Response.Headers.ETag = $"\"{version}\"";
            Response.Headers.CacheControl = "no-store";
            return Ok(new { id = updateId, status = "published", editVersion = version });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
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

    private static bool Validate(UpdateDraft request, out string? error)
    {
        if (request.Title?.Length > 200 || request.Summary?.Length > 1000 || request.Version?.Length > 80)
        { error = "content_too_long"; return false; }
        foreach (var section in Sections(request))
            if (section.Value.Length > 30000) { error = "section_too_long"; return false; }
        if (request.Sections is not null && request.Sections.Keys.Any(key => key is not ("newFeatures" or "changes" or "fixes" or "balance")))
        { error = "unknown_update_section"; return false; }
        error = null;
        return true;
    }

    private static IReadOnlyDictionary<string, string> Sections(UpdateDraft request)
    {
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        if (request.Sections is not null)
            foreach (var (key, value) in request.Sections)
                Add(key, value);
        return result;
        void Add(string key, string? value) { if (!string.IsNullOrWhiteSpace(value)) result[key] = value.Trim(); }
    }

    private static bool TryExpectedVersion(string? header, out long value, out int status)
    {
        value = 0;
        status = 400;
        if (string.IsNullOrWhiteSpace(header)) { status = 428; return false; }
        return header.Length > 2 && header[0] == '\"' && header[^1] == '\"' &&
            long.TryParse(header.AsSpan(1, header.Length - 2), out value) && value > 0;
    }

    private static object Record(string id, UpdateDraft content, long version) => new
    {
        id,
        status = "draft",
        draft = new { title = content.Title, summary = content.Summary, version = content.Version,
            releaseDate = content.ReleaseDate, coverMediaId = content.CoverMediaId,
            sections = Sections(content) },
        published = (object?)null,
        scheduledAt = (DateTimeOffset?)null,
        editVersion = version,
        commentsEnabled = true
    };

    public sealed record UpdateDraft([property: StringLength(200)] string? Title,
        [property: StringLength(1000)] string? Summary, [property: StringLength(80)] string? Version,
        DateOnly? ReleaseDate, [property: StringLength(128)] string? CoverMediaId,
        Dictionary<string, string>? Sections);
    public sealed record PublishRequest([property: Required] string Mode, DateTimeOffset? ScheduledAt);
}
