using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

[ApiController]
public sealed class SocialController(IAntiforgery antiforgery, IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly SqlWebsiteFeatures? store = services.GetService<SqlWebsiteFeatures>();
    [HttpGet("api/news/{materialId}/comments")]
    public Task<IActionResult> GetNewsComments(string materialId, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default) =>
        GetMaterialComments("news", materialId, null, page, pageSize, cancellationToken);

    [HttpGet("api/updates/{materialId}/comments")]
    public Task<IActionResult> GetUpdateComments(string materialId, int page = 1, int pageSize = 20, CancellationToken cancellationToken = default) =>
        GetMaterialComments("update", materialId, null, page, pageSize, cancellationToken);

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
        if (status is not ("visible" or "hidden") || page < 1 || pageSize is < 1 or > 50)
            return BadRequest(new { code = "invalid_query" });
        var rows = await store.GetModerationCommentsAsync(status, page, pageSize, cancellationToken);
        var items = rows.Take(pageSize).ToArray();
        return Ok(new { items, page, pageSize, nextPage = rows.Length > pageSize ? page + 1 : (int?)null });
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
    [HttpPost("api/news/{materialId}/comments")]
    public Task<IActionResult> CreateNewsComment(string materialId, [FromBody] NewComment request, CancellationToken cancellationToken) =>
        CreateMaterialComment("news", materialId, request, cancellationToken);

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/updates/{materialId}/comments")]
    public Task<IActionResult> CreateUpdateComment(string materialId, [FromBody] NewComment request, CancellationToken cancellationToken) =>
        CreateMaterialComment("update", materialId, request, cancellationToken);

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

    private bool CanModerate() => SessionSnapshot.ReadProfile(User)?.Role is "moderator" or "owner";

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

    public sealed record NewComment([property: Required, StringLength(1000, MinimumLength = 1)] string? Text,
        string? RootId, string? ReplyToCommentId);
    public sealed record EditCommentRequest([property: Required, StringLength(1000, MinimumLength = 1)] string? Text);
    public sealed record ReactionRequest([property: Required, StringLength(128, MinimumLength = 1)] string TypeId);
}
