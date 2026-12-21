using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

[ApiController]
public sealed class SocialController(IAntiforgery antiforgery, IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly SqlWebsiteFeatures? store = services.GetService<SqlWebsiteFeatures>();
    [HttpGet("api/news/{newsId}/comments")]
    public Task<IActionResult> GetNewsComments(string newsId, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default) =>
        GetMaterialComments("news", newsId, null, page, pageSize, cancellationToken);

    [HttpGet("api/updates/{updateId}/comments")]
    public Task<IActionResult> GetUpdateComments(string updateId, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default) =>
        GetMaterialComments("update", updateId, null, page, pageSize, cancellationToken);

    [HttpGet("api/comments/{rootCommentId}/replies")]
    public async Task<IActionResult> GetReplies(string rootCommentId, int page = 1, int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (store is null) return ServiceUnavailable();
        if (page < 1 || pageSize is < 1 or > 50) return BadRequest(new { code = "invalid_pagination" });
        var material = await store.GetCommentMaterialAsync(rootCommentId, cancellationToken);
        if (material is null) return NotFound();
        return await GetMaterialComments(material.Value.Kind, material.Value.PublicId, rootCommentId, page, pageSize, cancellationToken);
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPatch("api/comments/{commentId}")]
    public async Task<IActionResult> EditComment(string commentId, [FromBody] EditCommentRequest request,
        CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        if (!await IsValidRequestAsync()) return Forbid();
        var text = request.Text?.Trim();
        if (string.IsNullOrWhiteSpace(text) || text.Length > 1000) return BadRequest(new { code = "invalid_comment_text" });
        try
        {
            var changed = await store.EditOwnCommentAsync(commentId, await GetUserIdAsync(cancellationToken), text, cancellationToken);
            if (!changed) return Forbid();
            return Ok(await store.GetCommentByIdAsync(commentId, cancellationToken));
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (SqlException) { return StatusCode(500, new { code = "database_operation_failed" }); }
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpDelete("api/comments/{commentId}")]
    public async Task<IActionResult> DeleteComment(string commentId, CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        if (!await IsValidRequestAsync()) return Forbid();
        var changed = await store.DeleteOwnCommentAsync(commentId, await GetUserIdAsync(cancellationToken), cancellationToken);
        return changed ? NoContent() : Forbid();
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/moderation/comments")]
    public async Task<IActionResult> GetModerationComments(string status = "visible", int page = 1, int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        if (store is null) return ServiceUnavailable();
        if (!CanModerate()) return Forbid();
        if (status is not ("all" or "visible" or "hidden") || page < 1 || pageSize is < 1 or > 50)
            return BadRequest(new { code = "invalid_query" });
        var rows = await store.GetModerationCommentsAsync(status, page, pageSize, cancellationToken);
        var items = rows.Take(pageSize).Select(row => new
        {
            comment = row.Comment,
            row.ModerationStatus,
            row.HiddenAt,
            row.HiddenReason
        }).ToArray();
        Response.Headers.CacheControl = "no-store";
        return Ok(new { items, page, pageSize, nextPage = rows.Length > pageSize ? page + 1 : (int?)null });
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/moderation/comment-bans")]
    public async Task<IActionResult> GetCommentBans(int page = 1, int pageSize = 20, CancellationToken cancellationToken = default)
    {
        if (store is null) return ServiceUnavailable();
        if (!CanModerate()) return Forbid();
        if (page < 1 || pageSize is < 1 or > 50) return BadRequest(new { code = "invalid_pagination" });
        var rows = await store.ListCommentBansAsync(page, pageSize, cancellationToken);
        return Ok(new { items = rows.Take(pageSize).Select(row => new { row.UserId, row.RestrictedAt, row.ExpiresAt, row.Reason }),
            page, pageSize, nextPage = rows.Length > pageSize ? page + 1 : (int?)null });
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPut("api/moderation/users/{userId}/comment-ban")]
    public async Task<IActionResult> SetCommentBan(string userId, [FromBody] CommentBanRequest request, CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        if (!CanModerate()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (request.ExpiresAt is not null && request.ExpiresAt <= DateTimeOffset.UtcNow || request.Reason?.Length > 1000)
            return UnprocessableEntity(new { code = "invalid_restriction" });
        try
        {
            var moderatorId = await GetUserIdAsync(cancellationToken);
            if (!await store.SetCommentBanAsync(userId, moderatorId, request.ExpiresAt, request.Reason, cancellationToken)) return NotFound();
            var row = (await store.ListCommentBansAsync(1, 1000, cancellationToken)).Single(item => item.UserId == userId);
            return Ok(new { row.UserId, row.RestrictedAt, row.ExpiresAt, row.Reason });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpDelete("api/moderation/users/{userId}/comment-ban")]
    public async Task<IActionResult> RemoveCommentBan(string userId, CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        if (!CanModerate()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (!await store.RemoveCommentBanAsync(userId, cancellationToken)) return NotFound();
        return NoContent();
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/moderation/comments/{commentId}/hide")]
    public Task<IActionResult> HideComment(string commentId, CancellationToken cancellationToken) =>
        SetCommentHidden(commentId, true, cancellationToken);

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/moderation/comments/{commentId}/restore")]
    public Task<IActionResult> RestoreComment(string commentId, CancellationToken cancellationToken) =>
        SetCommentHidden(commentId, false, cancellationToken);

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/news/{newsId}/comments")]
    public Task<IActionResult> CreateNewsComment(string newsId, [FromBody] NewComment request, CancellationToken cancellationToken) =>
        CreateMaterialComment("news", newsId, request, cancellationToken);

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/updates/{updateId}/comments")]
    public Task<IActionResult> CreateUpdateComment(string updateId, [FromBody] NewComment request, CancellationToken cancellationToken) =>
        CreateMaterialComment("update", updateId, request, cancellationToken);

    [HttpGet("api/news/{newsId}/reactions")]
    public async Task<IActionResult> GetReactionCounts(string newsId, CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        var userId = await GetOptionalUserIdAsync(cancellationToken);
        var counts = await store.GetReactionCountsAsync(newsId, userId, cancellationToken);
        if (counts is null) return NotFound();
        Response.Headers.CacheControl = "no-store";
        return Ok(new
        {
            counts = counts.Items.Select(item => new { typeId = item.Id, count = item.Count }),
            myReactionTypeId = counts.Items.FirstOrDefault(item => item.IsMine)?.Id
        });
    }

    [HttpGet("api/reactions/types")]
    public async Task<IActionResult> GetReactionTypes(CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        return Ok(new { items = await store.GetReactionTypesAsync(cancellationToken) });
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPut("api/news/{newsId}/reaction")]
    public async Task<IActionResult> SetReaction(string newsId, [FromBody] ReactionRequest request, CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        if (!await IsValidRequestAsync()) return Forbid();
        var userId = await GetUserIdAsync(cancellationToken);
        try
        {
            await store.SetReactionAsync(newsId, userId, request.TypeId, cancellationToken);
            return await GetReactionCounts(newsId, cancellationToken);
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpDelete("api/news/{newsId}/reaction")]
    public async Task<IActionResult> RemoveReaction(string newsId, CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        if (!await IsValidRequestAsync()) return Forbid();
        var userId = await GetUserIdAsync(cancellationToken);
        if (!await store.IsPublishedMaterialAsync("news", newsId, cancellationToken)) return NotFound();
        await store.RemoveReactionAsync(newsId, userId, cancellationToken);
        Response.Headers.CacheControl = "no-store";
        return NoContent();
    }

    private async Task<IActionResult> GetMaterialComments(string kind, string materialId, string? rootId,
        int page, int pageSize, CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        if (page < 1 || pageSize is < 1 or > 50) return BadRequest(new { code = "invalid_pagination" });
        if (!await store.IsPublishedMaterialAsync(kind, materialId, cancellationToken)) return NotFound();
        var rows = await store.GetCommentsAsync(kind, materialId, rootId, page, pageSize, cancellationToken);
        var items = rows.Take(pageSize).ToArray();
        return Ok(new { items, page, pageSize, nextPage = rows.Length > pageSize ? page + 1 : (int?)null });
    }

    private async Task<IActionResult> CreateMaterialComment(string kind, string materialId, NewComment request,
        CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        if (!await IsValidRequestAsync()) return Forbid();
        var text = request.Text?.Trim();
        if (string.IsNullOrWhiteSpace(text) || text.Length > 1000) return BadRequest(new { code = "invalid_comment_text" });
        try
        {
            var userId = await GetUserIdAsync(cancellationToken);
            var comment = await store.CreateCommentAsync(kind, materialId, userId, text,
                request.RootId, request.ReplyToCommentId, cancellationToken);
            Response.Headers.CacheControl = "no-store";
            return Created($"/api/comments/{comment.Id}", comment);
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    private async Task<IActionResult> SetCommentHidden(string commentId, bool hidden, CancellationToken cancellationToken)
    {
        if (store is null) return ServiceUnavailable();
        if (!CanModerate()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        var id = await GetUserIdAsync(cancellationToken);
        var changed = await store.SetCommentHiddenAsync(commentId, id, hidden, cancellationToken);
        return changed ? NoContent() : NotFound();
    }

    private bool CanModerate() => SessionSnapshot.ReadProfile(User)?.Role is "moderator" or "admin" or "owner";

    private async Task<long> GetUserIdAsync(CancellationToken cancellationToken)
    {
        var profile = SessionSnapshot.ReadProfile(User) ?? throw new UnauthorizedAccessException();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/')
            ?? throw new InvalidOperationException("Keycloak issuer is not configured.");
        var role = User.FindAll("zarya_roles").Select(claim => claim.Value)
            .FirstOrDefault(value => value is "owner" or "admin" or "moderator") ?? "user";
        return await store!.EnsureAccountAsync(issuer, profile.Id, role, profile.DisplayName, cancellationToken);
    }

    private async Task<long?> GetOptionalUserIdAsync(CancellationToken cancellationToken) =>
        User.Identity?.IsAuthenticated == true ? await GetUserIdAsync(cancellationToken) : null;

    private async Task<bool> IsValidRequestAsync()
    {
        if (Request.Headers.TryGetValue("Origin", out var origin) &&
            !string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) return false;
        return await antiforgery.IsRequestValidAsync(HttpContext);
    }

    private IActionResult ServiceUnavailable()
    {
        return StatusCode(StatusCodes.Status503ServiceUnavailable, new { code = "sql_storage_required" });
    }

    public sealed record NewComment([param: Required, StringLength(1000, MinimumLength = 1)] string? Text,
        string? RootId, string? ReplyToCommentId);
    public sealed record EditCommentRequest([param: Required, StringLength(1000, MinimumLength = 1)] string? Text);
    public sealed record ReactionRequest([param: Required, StringLength(128, MinimumLength = 1)] string TypeId);
    public sealed record CommentBanRequest(DateTimeOffset? ExpiresAt, [param: StringLength(1000)] string? Reason);
}
