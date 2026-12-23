// Модуль AccountRecoveryController.cs — восстановление доступа к профилю.
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс AccountRecoveryController — восстановление доступа к профилю.
// Зависимости: antiforgery — проверка защитного токена; keycloak — управление внешними аккаунтами; services — получение зависимостей приложения; configuration — настройки приложения.
[ApiController]
public sealed class AccountRecoveryController(IAntiforgery antiforgery, KeycloakAdminClient keycloak,
    IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly AccountOperationStore? operations = services.GetService<AccountOperationStore>();
    private readonly AccountSecondFactorStore? factors = services.GetService<AccountSecondFactorStore>();
    private readonly KeycloakPasswordVerifier verifier = new(services.GetRequiredService<IHttpClientFactory>(), configuration);

    // CompletePasswordRecovery — завершает восстановление пароля (POST api/auth/password-recovery/complete).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/password-recovery/complete")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> CompletePasswordRecovery([FromBody] PasswordResetRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        if (operations is null) return Unavailable();
        if (!ValidPassword(request.NewPassword)) return UnprocessableEntity(new { code = "password_policy_failed" });
        try
        {
            var ticket = await operations.ConsumeAsync(request.Token, "password-recovery", cancellationToken);
            var subject = await operations.GetSubjectAsync(ticket.UserId, cancellationToken);
            if (subject is null) return NotFound(new { code = "account_not_found" });
            await keycloak.SetPasswordAsync(subject, request.NewPassword, cancellationToken);
            services.GetRequiredService<SessionTicketStore>().RevokeUserSessions(subject);
            Response.Headers.CacheControl = "no-store";
            return NoContent();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // CompleteAssistedRecovery — завершает восстановление с помощью администратора.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/2fa/assisted-recovery/complete")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> CompleteAssistedRecovery([FromBody] TokenRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        if (operations is null || factors is null) return Unavailable();
        try
        {
            var inspected = await operations.InspectAsync(request.Token, "assisted-2fa-recovery", cancellationToken);
            var subject = await operations.GetSubjectAsync(inspected.UserId, cancellationToken);
            if (subject is null) return NotFound(new { code = "account_not_found" });
            var roles = await keycloak.GetRealmRoleNamesAsync(subject, cancellationToken);
            var currentRole = new[] { "owner", "admin", "moderator" }.FirstOrDefault(roles.Contains) ?? "user";
            if (currentRole == "owner") return Forbid();
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            var store = services.GetRequiredService<SqlWebsiteFeatures>();
            if (!string.IsNullOrWhiteSpace(issuer)) await store.SyncRoleIfPresentAsync(issuer, subject, currentRole, cancellationToken);
            var ticket = await operations.ConsumeAsync(request.Token, "assisted-2fa-recovery", cancellationToken);
            var role = await factors.ResetForAssistedRecoveryAsync(ticket.UserId, cancellationToken);
            await keycloak.RemoveTotpCredentialsAsync(subject, cancellationToken);
            services.GetRequiredService<SessionTicketStore>().RevokeUserSessions(subject);
            Response.Headers.CacheControl = "no-store";
            return Ok(new { status = role == "user" ? "two_factor_disabled" : "two_factor_setup_required" });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // RequestOwnerRecovery — принимает заявку на восстановление доступа владельца.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/owner/emergency-recovery/request")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> RequestOwnerRecovery([FromBody] EmergencyStartRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        if (operations is null || factors is null) return Unavailable();
        try
        {
            var user = await keycloak.FindByEmailAsync(request.Email.Trim(), cancellationToken);
            if (user is not null && user.EmailVerified && (await keycloak.GetRealmRoleNamesAsync(user.Id, cancellationToken)).Contains("owner", StringComparer.Ordinal))
            {
                var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
                var store = services.GetRequiredService<SqlWebsiteFeatures>();
                if (!string.IsNullOrWhiteSpace(issuer))
                {
                    await store.EnsureAccountAsync(issuer, user.Id, "owner", user.FirstName ?? user.Username, cancellationToken);
                    var account = await factors.GetUserIdAsync(issuer, user.Id, cancellationToken);
                    if (await factors.HasEmergencyKeyAsync(account, cancellationToken))
                        await operations.CreateTokenAsync(account, "owner-emergency-recovery", user.Email, cancellationToken, lifetimeMinutes: 20);
                }
            }
            Response.Headers.CacheControl = "no-store";
            return Accepted();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // CompleteOwnerRecovery — завершает восстановление учётной записи владельца.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/owner/emergency-recovery/complete")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> CompleteOwnerRecovery([FromBody] EmergencyCompleteRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        if (operations is null || factors is null) return Unavailable();
        try
        {
            var inspected = await operations.InspectAsync(request.Token, "owner-emergency-recovery", cancellationToken);
            var subject = await operations.GetSubjectAsync(inspected.UserId, cancellationToken);
            if (subject is null) return Unauthorized(new { code = "invalid_recovery_proof" });
            var target = await keycloak.GetUserAsync(subject, cancellationToken);
            if (!target.EmailVerified || !(await keycloak.GetRealmRoleNamesAsync(subject, cancellationToken)).Contains("owner", StringComparer.Ordinal))
                return Unauthorized(new { code = "invalid_recovery_proof" });
            if (!await factors.VerifyEmergencyKeyAsync(inspected.UserId, request.EmergencyKey, cancellationToken))
                return Unauthorized(new { code = "invalid_recovery_proof" });
            if (!await verifier.VerifyAsync(target.Username, request.Password, cancellationToken)) return Unauthorized(new { code = "invalid_recovery_proof" });
            await operations.ConsumeAsync(request.Token, "owner-emergency-recovery", cancellationToken);
            await factors.ResetOwnerForEmergencyRecoveryAsync(inspected.UserId, cancellationToken);
            await keycloak.RemoveTotpCredentialsAsync(subject, cancellationToken);
            services.GetRequiredService<SessionTicketStore>().RevokeUserSessions(subject);
            await SignInRestrictedOwner(target);
            Response.Headers.CacheControl = "no-store";
            return Ok(new { state = "two_factor_setup_required" });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // RotateOwnerKey — выпускает новый аварийный ключ владельца.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/auth/owner/emergency-key/rotate")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> RotateOwnerKey([FromBody] EmergencyKeyRotateRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        var profile = SessionSnapshot.ReadProfile(User);
        if (profile?.Role != "owner") return Forbid();
        if (factors is null) return Unavailable();
        try
        {
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            var account = await factors.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            string key;
            if (await factors.IsEnabledAsync(account, cancellationToken))
            {
                if (!await verifier.VerifyAsync(profile.Username, request.Password, cancellationToken)) return Unauthorized(new { code = "invalid_credentials" });
                key = await factors.RotateEmergencyKeyAsync(account, request.TotpCode, cancellationToken);
            }
            else
            {
                if (!profile.TwoFactorEnabled || !await verifier.VerifyAsync(profile.Username, request.Password, cancellationToken, request.TotpCode))
                    return Unauthorized(new { code = "invalid_owner_proof" });
                key = await factors.RotateEmergencyKeyAfterExternalProofAsync(account, cancellationToken);
            }
            Response.Headers.CacheControl = "no-store";
            return Ok(new { emergencyKey = key });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // SignInRestrictedOwner — открывает ограниченный сеанс восстановления владельца.
    // Вход: user — данные пользователя.
    // Результат: задача без возвращаемого значения.
    private async Task SignInRestrictedOwner(KeycloakAdminClient.KeycloakDirectoryUser user)
    {
        var claims = new List<Claim>
        {
            new("sub", user.Id), new("preferred_username", user.Username), new("name", user.FirstName ?? user.Username),
            new("email", user.Email), new("email_verified", "true"), new("zarya_roles", "owner"),
            new("zarya_session_binding", Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32)))
        };
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, WebsiteAuthentication.CookieScheme));
        await HttpContext.SignInAsync(WebsiteAuthentication.CookieScheme, principal,
            new AuthenticationProperties { IsPersistent = false, ExpiresUtc = DateTimeOffset.UtcNow.AddMinutes(15) });
    }

    // Unavailable — возвращает ответ о недоступности требуемой службы.
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private IActionResult Unavailable() => StatusCode(503, new { code = "sql_storage_required" });
    // ValidCsrf — проверяет маркер защиты формы.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> ValidCsrf() =>
        (!Request.Headers.TryGetValue("Origin", out var origin) || string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) &&
        await antiforgery.IsRequestValidAsync(HttpContext);
    // ValidPassword — проверяет соблюдение правил пароля.
    // Вход: value — проверяемое значение.
    // Результат: true при выполнении условия, иначе false.
    private static bool ValidPassword(string value) => value.Length is >= 8 and <= 128 && value.Any(char.IsLetter) && value.Any(char.IsDigit);

    // Запись PasswordResetRequest — поля запроса (AccountRecovery).
    // Поля: Token, NewPassword.
    public sealed record PasswordResetRequest([param: Required, StringLength(256, MinimumLength = 1)] string Token,
        [param: Required, StringLength(128, MinimumLength = 8)] string NewPassword);
    // Запись TokenRequest — поля запроса (AccountRecovery).
    // Поля: Token.
    public sealed record TokenRequest([param: Required, StringLength(256, MinimumLength = 1)] string Token);
    // Запись EmergencyStartRequest — поля запроса (AccountRecovery).
    // Поля: Email.
    public sealed record EmergencyStartRequest([param: Required, EmailAddress, StringLength(320)] string Email);
    // Запись EmergencyCompleteRequest — поля запроса (AccountRecovery).
    // Поля: Token, Password, EmergencyKey.
    public sealed record EmergencyCompleteRequest([param: Required, StringLength(256, MinimumLength = 1)] string Token,
        [param: Required] string Password, [param: Required, StringLength(256, MinimumLength = 1)] string EmergencyKey);
    // Запись EmergencyKeyRotateRequest — поля запроса (AccountRecovery).
    // Поля: Password, TotpCode.
    public sealed record EmergencyKeyRotateRequest([param: Required] string Password,
        [param: Required, RegularExpression("^[0-9]{6,12}$")] string TotpCode);
}
