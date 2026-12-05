using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

[ApiController]
public class AuthController(IAntiforgery antiforgery, IAuthenticationSchemeProvider schemes) : ControllerBase
{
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
    public IActionResult GetMe()
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(SessionSnapshot.ReadProfile(User));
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
