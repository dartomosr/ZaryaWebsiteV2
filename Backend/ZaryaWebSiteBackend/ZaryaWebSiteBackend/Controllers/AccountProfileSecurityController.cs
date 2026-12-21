using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

[ApiController]
public sealed class AccountProfileSecurityController(IAntiforgery antiforgery, KeycloakAdminClient keycloak,
    IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly AccountOperationStore? operations = services.GetService<AccountOperationStore>();
    private readonly AccountSecondFactorStore? factors = services.GetService<AccountSecondFactorStore>();
    private readonly KeycloakPasswordVerifier verifier = new(services.GetRequiredService<IHttpClientFactory>(), configuration);

    [HttpPost("api/auth/email/verify")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> VerifyEmail([FromBody] TokenRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        if (operations is null) return Unavailable();
        try
        {
            var ticket = await operations.ConsumeAsync(request.Token, null, cancellationToken);
            if (ticket.Kind is not ("email-verification" or "email-change")) return UnprocessableEntity(new { code = "token_operation_mismatch" });
            var subject = await operations.GetSubjectAsync(ticket.UserId, cancellationToken);
            if (subject is null) return NotFound(new { code = "account_not_found" });
            if (ticket.Kind == "email-change")
            {
                if (string.IsNullOrWhiteSpace(ticket.RequestedEmail)) return StatusCode(500, new { code = "email_change_data_missing" });
                await keycloak.UpdateEmailAsync(subject, ticket.RequestedEmail, true, cancellationToken);
                await operations.ClearPendingEmailAsync(ticket.UserId, cancellationToken);
                await RefreshCurrentUserEmail(subject, ticket.RequestedEmail, true);
            }
            else
            {
                var user = await keycloak.GetUserAsync(subject, cancellationToken);
                await keycloak.UpdateEmailAsync(subject, user.Email, true, cancellationToken);
                await RefreshCurrentUserEmail(subject, user.Email, true);
            }
            Response.Headers.CacheControl = "no-store";
            return NoContent();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    [Authorize]
    [HttpPost("api/auth/email/unverified-address")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> ChangeUnverifiedAddress([FromBody] UnverifiedAddressRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        if (SessionSnapshot.FromPrincipal(User, null).State != "email_verification_required") return Forbid();
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        if (operations is null) return Unavailable();
        try
        {
            if (!await verifier.VerifyAsync(profile.Username, request.Password, cancellationToken)) return Unauthorized(new { code = "invalid_credentials" });
            var existing = await keycloak.FindByEmailAsync(request.Email.Trim(), cancellationToken);
            if (existing is not null && existing.Id != profile.Id) return Conflict(new { code = "email_already_in_use" });
            await keycloak.UpdateEmailAsync(profile.Id, request.Email.Trim(), false, cancellationToken);
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            var account = await operations.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            await operations.CreateTokenAsync(account, "email-verification", request.Email.Trim(), cancellationToken,
                requestedBy: account, lifetimeMinutes: 1440);
            await RefreshCurrentUserEmail(profile.Id, request.Email.Trim(), false);
            Response.Headers.CacheControl = "no-store";
            return Accepted();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/me/email-change")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> RequestEmailChange([FromBody] EmailChangeRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        if (operations is null) return Unavailable();
        try
        {
            if (!await verifier.VerifyAsync(profile.Username, request.Password, cancellationToken)) return Unauthorized(new { code = "invalid_credentials" });
            var existing = await keycloak.FindByEmailAsync(request.NewEmail.Trim(), cancellationToken);
            if (existing is not null && existing.Id != profile.Id) return Conflict(new { code = "email_already_in_use" });
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            var account = await operations.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            await operations.CreateTokenAsync(account, "email-change", request.NewEmail.Trim(), cancellationToken,
                request.NewEmail.Trim(), account, lifetimeMinutes: 1440);
            Response.Headers.CacheControl = "no-store";
            return Accepted();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/me/email-change/resend")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> ResendEmailChange(CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        if (operations is null) return Unavailable();
        try
        {
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            var account = await operations.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            var pendingEmail = await operations.GetPendingEmailAsync(account, cancellationToken);
            if (string.IsNullOrWhiteSpace(pendingEmail)) return Conflict(new { code = "no_pending_email_change" });
            await operations.CreateTokenAsync(account, "email-change", pendingEmail, cancellationToken,
                pendingEmail, account, lifetimeMinutes: 1440);
            Response.Headers.CacheControl = "no-store";
            return Accepted();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpDelete("api/me/email-change")]
    public async Task<IActionResult> CancelEmailChange(CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        if (operations is null) return Unavailable();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
        var account = await operations.GetUserIdAsync(issuer, profile.Id, cancellationToken);
        await operations.CancelPendingEmailAsync(account, cancellationToken);
        Response.Headers.CacheControl = "no-store";
        return NoContent();
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/me/password")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        if (!ValidNewPassword(request.NewPassword)) return UnprocessableEntity(new { code = "password_policy_failed" });
        try
        {
            if (!await verifier.VerifyAsync(profile.Username, request.CurrentPassword, cancellationToken)) return Unauthorized(new { code = "invalid_credentials" });
            var proofError = await VerifyFactorIfRequired(profile, request.Proof, cancellationToken);
            if (proofError is not null) return proofError;
            await keycloak.SetPasswordAsync(profile.Id, request.NewPassword, cancellationToken);
            services.GetRequiredService<SessionTicketStore>().RevokeUserSessions(profile.Id);
            await HttpContext.SignOutAsync(WebsiteAuthentication.CookieScheme);
            Response.Headers.CacheControl = "no-store";
            return NoContent();
        }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/me/delete")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> DeleteAccount([FromBody] DeleteAccountRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        if (operations is null) return Unavailable();
        try
        {
            if (!await verifier.VerifyAsync(profile.Username, request.Password, cancellationToken)) return Unauthorized(new { code = "invalid_credentials" });
            var proofError = await VerifyFactorIfRequired(profile, request.Proof, cancellationToken);
            if (proofError is not null) return proofError;
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            var account = await operations.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            await keycloak.GetUserAsync(profile.Id, cancellationToken);
            await operations.DeleteAccountAsync(account, request.Comments, cancellationToken);
            await keycloak.DeleteUserAsync(profile.Id, cancellationToken);
            services.GetRequiredService<SessionTicketStore>().RevokeUserSessions(profile.Id);
            await HttpContext.SignOutAsync(WebsiteAuthentication.CookieScheme);
            Response.Headers.CacheControl = "no-store";
            return NoContent();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    private async Task<IActionResult?> VerifyFactorIfRequired(UserProfile profile, FactorProof? proof, CancellationToken cancellationToken)
    {
        if (!profile.TwoFactorEnabled) return null;
        if (proof is null) return Forbid();
        if (factors is null) return Unavailable();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
        try
        {
            var account = await factors.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            await factors.VerifyAndConsumeAsync(account, proof.Method, proof.Code, cancellationToken);
            return null;
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    private async Task RefreshCurrentUserEmail(string subject, string email, bool verified)
    {
        var isCurrent = User.Identity?.IsAuthenticated == true && User.FindFirstValue("sub") == subject;
        var authentication = isCurrent ? await HttpContext.AuthenticateAsync(WebsiteAuthentication.CookieScheme) : null;
        services.GetRequiredService<SessionTicketStore>().RevokeUserSessions(subject);
        if (authentication is null || !authentication.Succeeded) return;
        if (authentication.Principal?.Identity is not ClaimsIdentity identity) return;
        var oldEmail = identity.FindFirst("email");
        if (oldEmail is not null) identity.RemoveClaim(oldEmail);
        var oldVerified = identity.FindFirst("email_verified");
        if (oldVerified is not null) identity.RemoveClaim(oldVerified);
        identity.AddClaim(new Claim("email", email));
        identity.AddClaim(new Claim("email_verified", verified ? "true" : "false"));
        await HttpContext.SignOutAsync(WebsiteAuthentication.CookieScheme);
        await HttpContext.SignInAsync(WebsiteAuthentication.CookieScheme, authentication.Principal, authentication.Properties);
    }

    private IActionResult Unavailable() => StatusCode(503, new { code = "sql_storage_required" });
    private async Task<bool> ValidCsrf() =>
        (!Request.Headers.TryGetValue("Origin", out var origin) || string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) &&
        await antiforgery.IsRequestValidAsync(HttpContext);
    private static bool ValidNewPassword(string password) => password.Length is >= 8 and <= 128 && password.Any(char.IsLetter) && password.Any(char.IsDigit);

    public sealed record TokenRequest([property: Required, StringLength(256, MinimumLength = 1)] string Token);
    public sealed record UnverifiedAddressRequest([property: Required, EmailAddress, StringLength(320)] string Email, [property: Required] string Password);
    public sealed record EmailChangeRequest([property: Required, EmailAddress, StringLength(320)] string NewEmail,
        [property: Required] string Password);
    public sealed record FactorProof([property: Required, RegularExpression("^(totp|recovery_code)$")] string Method,
        [property: Required, StringLength(128, MinimumLength = 1)] string Code);
    public sealed record ChangePasswordRequest([property: Required] string CurrentPassword,
        [property: Required, StringLength(128, MinimumLength = 8)] string NewPassword, FactorProof? Proof);
    public sealed record DeleteAccountRequest([property: Required] string Password,
        [property: Required, RegularExpression("^(keep_anonymized|erase_text)$")] string Comments, FactorProof? Proof);
}
