using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

[ApiController]
public class AuthController(IAntiforgery antiforgery, IAuthenticationSchemeProvider schemes,
    IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly SqlWebsiteFeatures? sqlFeatures = services.GetService<SqlWebsiteFeatures>();
    [HttpGet("api/auth/csrf")]
    public IActionResult GetCsrf()
    {
        var token = antiforgery.GetAndStoreTokens(HttpContext).RequestToken;
        Response.Headers.CacheControl = "no-store";
        return Ok(new { token });
    }

    [HttpGet("api/auth/session")]
    public async Task<IActionResult> GetSession()
    {
        var result = await HttpContext.AuthenticateAsync(WebsiteAuthentication.CookieScheme);
        Response.Headers.CacheControl = "no-store";
        return Ok(SessionSnapshot.FromPrincipal(User, result.Properties?.ExpiresUtc));
    }

    [HttpPost("api/auth/login")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> Login()
    {
        if (!await IsValidRequestAsync())
        {
            return StatusCode(StatusCodes.Status403Forbidden);
        }

        if (HttpContext.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody == true)
        {
            return BadRequest();
        }

        if (await schemes.GetSchemeAsync(WebsiteAuthentication.KeycloakScheme) is null)
        {
            await ApiErrors.WriteAsync(HttpContext, StatusCodes.Status503ServiceUnavailable);
            return new EmptyResult();
        }

        await HttpContext.ChallengeAsync(WebsiteAuthentication.KeycloakScheme,
            new AuthenticationProperties { RedirectUri = WebsiteAuthentication.LoginPage });

        var authorizationUrl = Response.Headers.Location.ToString();
        Response.Headers.Remove("Location");
        if (User.Identity?.IsAuthenticated == true)
        {
            await HttpContext.SignOutAsync(WebsiteAuthentication.CookieScheme);
        }

        Response.Headers.CacheControl = "no-store";
        return Ok(new { authorizationUrl });
    }

    [HttpPost("api/auth/logout")]
    public async Task<IActionResult> Logout()
    {
        if (!await IsValidRequestAsync())
        {
            return StatusCode(StatusCodes.Status403Forbidden);
        }

        await HttpContext.SignOutAsync(WebsiteAuthentication.CookieScheme);
        Response.Cookies.Delete(WebsiteAuthentication.CsrfCookie, new CookieOptions { Path = "/" });
        Response.Headers.CacheControl = "no-store";
        return NoContent();
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/me")]
    public async Task<IActionResult> GetMe(CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        var profile = SessionSnapshot.ReadProfile(User);
        if (profile is null || sqlFeatures is null) return Ok(profile);
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(issuer)) return Ok(profile);
        try
        {
            var userId = await EnsureSqlAccountAsync(profile, issuer, cancellationToken);
            var displayName = await sqlFeatures.GetDisplayNameAsync(userId, cancellationToken);
            return Ok(profile with { DisplayName = string.IsNullOrWhiteSpace(displayName) ? profile.DisplayName : displayName });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPatch("api/me")]
    public async Task<IActionResult> UpdateMe([FromBody] DisplayNamePatch request, CancellationToken cancellationToken)
    {
        if (!await IsValidRequestAsync())
        {
            return StatusCode(StatusCodes.Status403Forbidden);
        }

        var profile = SessionSnapshot.ReadProfile(User);
        if (profile is null)
        {
            return Unauthorized();
        }
        if (sqlFeatures is null)
        {
            await ApiErrors.WriteAsync(HttpContext, StatusCodes.Status503ServiceUnavailable);
            return new EmptyResult();
        }

        var displayName = request.DisplayName.Trim();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(issuer))
        {
            await ApiErrors.WriteAsync(HttpContext, StatusCodes.Status503ServiceUnavailable);
            return new EmptyResult();
        }

        try
        {
            var userId = await EnsureSqlAccountAsync(profile, issuer, cancellationToken);
            await sqlFeatures.SetDisplayNameAsync(userId, displayName, cancellationToken);
            Response.Headers.CacheControl = "no-store";
            return Ok(profile with { DisplayName = displayName });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    private Task<long> EnsureSqlAccountAsync(UserProfile profile, string issuer, CancellationToken cancellationToken)
    {
        var role = User.FindAll("zarya_roles").Select(claim => claim.Value)
            .FirstOrDefault(value => value is "owner" or "admin" or "moderator") ?? "user";
        return sqlFeatures!.EnsureAccountAsync(issuer, profile.Id, role, profile.DisplayName, cancellationToken);
    }

    private async Task<bool> IsValidRequestAsync()
    {
        if (Request.Headers.TryGetValue("Origin", out var origin) &&
            !string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return await antiforgery.IsRequestValidAsync(HttpContext);
    }
}

public sealed record DisplayNamePatch(
    [property: Required, StringLength(30, MinimumLength = 3)] string DisplayName);
