// Модуль AccountTwoFactorController.cs — настройка и проверка второго фактора.
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс AccountTwoFactorController — настройка и проверка второго фактора.
// Зависимости: antiforgery — проверка защитного токена; keycloak — управление внешними аккаунтами; services — получение зависимостей приложения; configuration — настройки приложения.
[ApiController]
[Authorize]
public sealed class AccountTwoFactorController(IAntiforgery antiforgery, KeycloakAdminClient keycloak,
    IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly AccountSecondFactorStore? factors = services.GetService<AccountSecondFactorStore>();
    private readonly KeycloakPasswordVerifier verifier = new(services.GetRequiredService<IHttpClientFactory>(), configuration);

    // StartSetup — начинает подключение второго фактора.
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/2fa/setup")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> StartSetup(CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        if (factors is null) return StatusCode(503, new { code = "sql_storage_required" });
        var profile = SessionSnapshot.ReadProfile(User);
        if (profile is null) return Unauthorized();
        var state = SessionSnapshot.FromPrincipal(User, null).State;
        if (state is not ("active" or "two_factor_setup_required")) return Conflict(new { code = "account_state_not_supported" });
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        var binding = User.FindFirstValue("zarya_session_binding");
        if (string.IsNullOrWhiteSpace(issuer) || string.IsNullOrWhiteSpace(binding)) return StatusCode(503, new { code = "session_binding_unavailable" });
        try
        {
            var account = await factors.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            var setup = await factors.StartSetupAsync(account, binding, profile.Username, cancellationToken);
            Response.Headers.CacheControl = "no-store";
            return Ok(new { secret = setup.Secret, otpauthUrl = setup.OtpauthUrl });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // ConfirmSetup — проверяет код и завершает настройку второго фактора.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/2fa/setup/confirm")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> ConfirmSetup([FromBody] TotpConfirm request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        if (factors is null) return StatusCode(503, new { code = "sql_storage_required" });
        var profile = SessionSnapshot.ReadProfile(User);
        if (profile is null) return Unauthorized();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        var binding = User.FindFirstValue("zarya_session_binding");
        if (string.IsNullOrWhiteSpace(issuer) || string.IsNullOrWhiteSpace(binding)) return StatusCode(503, new { code = "session_binding_unavailable" });
        try
        {
            var account = await factors.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            var result = await factors.ConfirmSetupAsync(account, binding, request.Code, profile.Role == "owner", cancellationToken);
            var identity = new ClaimsIdentity(User.Identity);
            var pending = identity.FindFirst("zarya_2fa_pending");
            if (pending is not null) identity.RemoveClaim(pending);
            if (!identity.HasClaim("zarya_2fa_enabled", "true")) identity.AddClaim(new Claim("zarya_2fa_enabled", "true"));
            await SignIn(identity);
            Response.Headers.CacheControl = "no-store";
            return Ok(new { status = "enabled", recoveryCodes = result.RecoveryCodes, emergencyKey = result.EmergencyKey });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // Challenge — начинает проверку личности (POST api/auth/2fa/challenge).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/2fa/challenge")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> Challenge([FromBody] TwoFactorProof request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        if (factors is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (SessionSnapshot.FromPrincipal(User, null).State != "two_factor_required") return Conflict(new { code = "two_factor_challenge_not_required" });
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
        try
        {
            var account = await factors.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            await factors.VerifyAndConsumeAsync(account, request.Method, request.Code, cancellationToken);
            var identity = new ClaimsIdentity(User.Identity);
            var pending = identity.FindFirst("zarya_2fa_pending");
            if (pending is not null) identity.RemoveClaim(pending);
            if (!identity.HasClaim("zarya_2fa_enabled", "true")) identity.AddClaim(new Claim("zarya_2fa_enabled", "true"));
            await SignIn(identity);
            Response.Headers.CacheControl = "no-store";
            return Ok(SessionSnapshot.FromPrincipal(new ClaimsPrincipal(identity), null));
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // Disable — отключает второй фактор учётной записи (POST api/auth/2fa/disable).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/2fa/disable")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> Disable([FromBody] TwoFactorCredentialRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        if (profile.Role != "user") return Forbid();
        if (factors is null) return StatusCode(503, new { code = "sql_storage_required" });
        bool validPassword;
        try { validPassword = await verifier.VerifyAsync(profile.Username, request.Password, cancellationToken,
            request.Proof.Method == "totp" ? request.Proof.Code : null); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        if (!validPassword) return Unauthorized(new { code = "invalid_credentials" });
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
        try
        {
            var account = await factors.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            if (await factors.IsEnabledAsync(account, cancellationToken))
                await factors.DisableAsync(account, request.Proof.Method, request.Proof.Code, cancellationToken);
            else if (request.Proof.Method == "totp" && profile.TwoFactorEnabled)
                await keycloak.RemoveTotpCredentialsAsync(profile.Id, cancellationToken);
            else return Conflict(new { code = "two_factor_not_enabled" });
            if (HttpContext.User.Identity is ClaimsIdentity identity)
            {
                var enabled = identity.FindFirst("zarya_2fa_enabled");
                if (enabled is not null) identity.RemoveClaim(enabled);
                foreach (var amr in identity.FindAll("amr").Where(claim => claim.Value == "otp").ToArray()) identity.RemoveClaim(amr);
                await SignIn(identity);
            }
            Response.Headers.CacheControl = "no-store";
            return NoContent();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // Rotate — заменяет предыдущий набор резервных кодов (POST api/auth/2fa/recovery-codes/rotate).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/2fa/recovery-codes/rotate")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> Rotate([FromBody] TwoFactorCredentialRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        if (factors is null) return StatusCode(503, new { code = "sql_storage_required" });
        try
        {
            if (!await verifier.VerifyAsync(profile.Username, request.Password, cancellationToken,
                    request.Proof.Method == "totp" ? request.Proof.Code : null)) return Unauthorized(new { code = "invalid_credentials" });
        }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
        try
        {
            var account = await factors.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            var codes = await factors.RotateRecoveryCodesAsync(account, request.Proof.Method, request.Proof.Code, cancellationToken);
            Response.Headers.CacheControl = "no-store";
            return Ok(new { recoveryCodes = codes });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // SignIn — создаёт сеанс после подтверждения личности.
    // Вход: identity — Identity.
    // Результат: задача без возвращаемого значения.
    private async Task SignIn(ClaimsIdentity identity)
    {
        var auth = await HttpContext.AuthenticateAsync(WebsiteAuthentication.CookieScheme);
        await HttpContext.SignOutAsync(WebsiteAuthentication.CookieScheme);
        await HttpContext.SignInAsync(WebsiteAuthentication.CookieScheme, new ClaimsPrincipal(identity), auth.Properties);
    }

    // ValidCsrf — проверяет маркер защиты формы.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> ValidCsrf() =>
        (!Request.Headers.TryGetValue("Origin", out var origin) || string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) &&
        await antiforgery.IsRequestValidAsync(HttpContext);

    // Запись TotpConfirm — данные для обмена (AccountTwoFactor).
    // Поля: Code.
    public sealed record TotpConfirm([param: Required, RegularExpression("^[0-9]{6,12}$")] string Code);
    // Запись TwoFactorProof — данные для обмена (AccountTwoFactor).
    // Поля: Method, Code.
    public sealed record TwoFactorProof([param: Required, RegularExpression("^(totp|recovery_code)$")] string Method,
        [param: Required, StringLength(128, MinimumLength = 1)] string Code);
    // Запись TwoFactorCredentialRequest — поля запроса (AccountTwoFactor).
    // Поля: Password, Proof.
    public sealed record TwoFactorCredentialRequest([param: Required] string Password, [param: Required] TwoFactorProof Proof);
}

// Класс KeycloakPasswordVerifier — представление данных Keycloak пароль Verifier.
// Зависимости: clients — фабрика HTTP-клиентов; configuration — настройки приложения.
internal sealed class KeycloakPasswordVerifier(IHttpClientFactory clients, IConfiguration configuration)
{
    // VerifyAsync — проверяет переданное подтверждение.
    // Вход: username — логин пользователя; password — пароль для проверки; cancellationToken — отмена запроса вызывающей стороной; totpCode — Totp Code.
    // Результат: true при выполнении условия, иначе false.
    public async Task<bool> VerifyAsync(string username, string password, CancellationToken cancellationToken, string? totpCode = null)
    {
        var authority = configuration["Keycloak:Authority"]?.TrimEnd('/');
        var clientId = configuration["Keycloak:PasswordVerifier:ClientId"];
        var secret = configuration["Keycloak:PasswordVerifier:ClientSecret"];
        if (string.IsNullOrWhiteSpace(authority) || string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(secret))
            throw new KeycloakAdminException(503, "keycloak_password_verifier_not_configured");
        var endpoint = new Uri(authority + "/protocol/openid-connect/token");
        var credentials = new Dictionary<string, string>
        {
            ["grant_type"] = "password", ["client_id"] = clientId, ["client_secret"] = secret,
            ["username"] = username, ["password"] = password, ["scope"] = "openid"
        };
        if (!string.IsNullOrWhiteSpace(totpCode)) credentials["totp"] = totpCode;
        using var response = await clients.CreateClient(nameof(KeycloakAdminClient)).PostAsync(endpoint,
            new FormUrlEncodedContent(credentials), cancellationToken);
        if (response.StatusCode is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.BadRequest) return false;
        if (!response.IsSuccessStatusCode) throw new KeycloakAdminException(503, "keycloak_password_verification_unavailable");
        return true;
    }
}
