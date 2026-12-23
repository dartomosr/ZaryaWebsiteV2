// Модуль AuthController.cs — регистрация, вход, сеансы и профиль.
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

// Класс AuthController — регистрация, вход, сеансы и профиль.
// Зависимости: antiforgery — проверка защитного токена; schemes — Schemes; services — получение зависимостей приложения; configuration — настройки приложения; keycloakAdmin — клиент управления аккаунтами.
[ApiController]
public class AuthController(IAntiforgery antiforgery, IAuthenticationSchemeProvider schemes,
    IServiceProvider services, IConfiguration configuration, KeycloakAdminClient keycloakAdmin) : ControllerBase
{
    private readonly SqlWebsiteFeatures? sqlFeatures = services.GetService<SqlWebsiteFeatures>();
    private readonly AccountOperationStore? accountOperations = services.GetService<AccountOperationStore>();
    // GetCsrf — выдаёт токен для подтверждения изменяющих запросов (GET api/auth/csrf).
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/auth/csrf")]
    public IActionResult GetCsrf()
    {
        var token = antiforgery.GetAndStoreTokens(HttpContext).RequestToken;
        Response.Headers.CacheControl = "no-store";
        return Ok(new { token });
    }

    // GetSession — возвращает текущее состояние входа.
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/auth/session")]
    public async Task<IActionResult> GetSession()
    {
        var result = await HttpContext.AuthenticateAsync(WebsiteAuthentication.CookieScheme);
        Response.Headers.CacheControl = "no-store";
        return Ok(SessionSnapshot.FromPrincipal(User, result.Properties?.ExpiresUtc));
    }

    // Login — начинает вход через поставщика удостоверений (POST api/auth/login).
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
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

    // Register — создаёт учётную запись и запускает подтверждение адреса (POST api/auth/register).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/auth/register")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> Register([FromBody] RegisterRequest request, CancellationToken cancellationToken)
    {
        if (!await IsValidRequestAsync()) return Forbid();
        if (request.DisplayName.Trim().Length < 3)
            return UnprocessableEntity(new { code = "invalid_display_name", message = "Имя должно содержать от 3 до 30 символов без пробелов по краям." });
        if (request.Password.Length < 8 || !request.Password.Any(char.IsLetter) || !request.Password.Any(char.IsDigit))
            return UnprocessableEntity(new { code = "password_policy_failed" });
        if (sqlFeatures is null || accountOperations is null) return StatusCode(503, new { code = "sql_storage_required" });
        try
        {
            var subject = await keycloakAdmin.RegisterAsync(request.Username.ToLowerInvariant(), request.DisplayName.Trim(),
                request.Email.Trim(), request.Password, cancellationToken);
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            await sqlFeatures.EnsureAccountAsync(issuer, subject, "user", request.DisplayName.Trim(), cancellationToken);
            var accountId = await accountOperations.GetUserIdAsync(issuer, subject, cancellationToken);
            await accountOperations.CreateTokenAsync(accountId, "email-verification", request.Email.Trim(), cancellationToken, lifetimeMinutes: 1440);
            Response.Headers.CacheControl = "no-store";
            return StatusCode(StatusCodes.Status201Created, new { status = "registered", message = "Check your email to verify the account." });
        }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // ResendVerification — повторно отправляет подтверждение адреса (POST api/auth/email/resend).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize]
    [HttpPost("api/auth/email/resend")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> ResendVerification(CancellationToken cancellationToken)
    {
        if (!await IsValidRequestAsync()) return Forbid();
        var profile = SessionSnapshot.ReadProfile(User);
        if (profile is null || profile.EmailVerified) return Forbid();
        if (accountOperations is null) return StatusCode(503, new { code = "sql_storage_required" });
        try
        {
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            var accountId = await accountOperations.GetUserIdAsync(issuer, profile.Id, cancellationToken);
            await accountOperations.CreateTokenAsync(accountId, "email-verification", profile.Email, cancellationToken,
                requestedBy: accountId, lifetimeMinutes: 1440);
            Response.Headers.CacheControl = "no-store";
            return Accepted();
        }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // Logout — завершает сеанс пользователя (POST api/auth/logout).
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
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

    // GetMe — возвращает профиль текущего пользователя (GET api/me).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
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
            var avatarId = await sqlFeatures.GetAvatarIdAsync(userId, cancellationToken);
            var pendingEmail = accountOperations is null ? null : await accountOperations.GetPendingEmailAsync(userId, cancellationToken);
            var avatarUrl = string.IsNullOrWhiteSpace(avatarId) ? null : $"/api/images/{avatarId}";
            return Ok(profile with { DisplayName = string.IsNullOrWhiteSpace(displayName) ? profile.DisplayName : displayName,
                AvatarUrl = avatarUrl, PendingEmail = pendingEmail });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // UpdateMe — проверяет и сохраняет отображаемое имя пользователя (PATCH api/me).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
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

        if (request.DisplayName.Trim().Length < 3)
            return UnprocessableEntity(new { code = "invalid_display_name", message = "Имя должно содержать от 3 до 30 символов без пробелов по краям." });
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

    // UploadAvatar — загружает на сервер аватар (PUT api/me/avatar).
    // Вход: file — выбранный файл; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPut("api/me/avatar")]
    [RequestSizeLimit(2 * 1024 * 1024 + 64 * 1024)]
    public async Task<IActionResult> UploadAvatar([FromForm] IFormFile? file, CancellationToken cancellationToken)
    {
        if (!await IsValidRequestAsync()) return Forbid();
        if (sqlFeatures is null || file is null) return file is null ? BadRequest(new { code = "file_required" }) : StatusCode(503, new { code = "sql_storage_required" });
        if (file.Length is <= 0 or > 2 * 1024 * 1024) return StatusCode(413, new { code = "file_too_large" });
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/'); var root = configuration["ImageStorage:Path"];
        if (string.IsNullOrWhiteSpace(issuer) || string.IsNullOrWhiteSpace(root)) return StatusCode(503, new { code = "media_storage_not_configured" });
        await using var stream = file.OpenReadStream(); using var memory = new MemoryStream(); await stream.CopyToAsync(memory, cancellationToken);
        var data = memory.ToArray(); var mime = DetectImage(data);
        if (mime is null) return UnprocessableEntity(new { code = "unsupported_image_type" });
        try
        {
            var userId = await EnsureSqlAccountAsync(profile, issuer, cancellationToken);
            var asset = await sqlFeatures.UploadMediaAsync(root, file.FileName, mime, data, userId, cancellationToken);
            await sqlFeatures.SetAvatarAsync(userId, asset.Id, cancellationToken);
            Response.Headers.CacheControl = "no-store";
            return Ok(profile with { AvatarUrl = asset.Url });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // DeleteAvatar — удаляет аватар (DELETE api/me/avatar).
    // Вход: cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpDelete("api/me/avatar")]
    public async Task<IActionResult> DeleteAvatar(CancellationToken cancellationToken)
    {
        if (!await IsValidRequestAsync()) return Forbid();
        if (sqlFeatures is null) return StatusCode(503, new { code = "sql_storage_required" });
        var profile = SessionSnapshot.ReadProfile(User); if (profile is null) return Unauthorized();
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/'); if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
        var userId = await EnsureSqlAccountAsync(profile, issuer, cancellationToken);
        await sqlFeatures.SetAvatarAsync(userId, null, cancellationToken);
        Response.Headers.CacheControl = "no-store";
        return Ok(profile with { AvatarUrl = null });
    }

    // EnsureSqlAccountAsync — связывает текущий профиль с локальной базой.
    // Вход: profile — данные учётной записи; issuer — поставщик удостоверения; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
    private Task<long> EnsureSqlAccountAsync(UserProfile profile, string issuer, CancellationToken cancellationToken)
    {
        var role = User.FindAll("zarya_roles").Select(claim => claim.Value)
            .FirstOrDefault(value => value is "owner" or "admin" or "moderator") ?? "user";
        return sqlFeatures!.EnsureAccountAsync(issuer, profile.Id, role, profile.DisplayName, cancellationToken);
    }

    // IsValidRequestAsync — проверяет защитный токен запроса.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> IsValidRequestAsync()
    {
        if (Request.Headers.TryGetValue("Origin", out var origin) &&
            !string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return await antiforgery.IsRequestValidAsync(HttpContext);
    }

    // DetectImage — определяет изображение.
    // Вход: bytes — двоичные данные.
    // Результат: string? или null при отсутствии данных.
    private static string? DetectImage(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff) return "image/jpeg";
        if (bytes.Length >= 8 && bytes[..8].SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })) return "image/png";
        if (bytes.Length >= 12 && bytes[..4].SequenceEqual("RIFF"u8) && bytes.Slice(8, 4).SequenceEqual("WEBP"u8)) return "image/webp";
        return null;
    }
}

// Запись DisplayNamePatch — поля запроса (Auth).
// Поля: DisplayName.
public sealed record DisplayNamePatch(
    [param: Required, StringLength(30, MinimumLength = 3)] string DisplayName);

// Запись RegisterRequest — поля запроса (Auth).
// Поля: Username, DisplayName, Email, Password.
public sealed record RegisterRequest(
    [param: Required, RegularExpression("^[a-zA-Z0-9_]{3,30}$")] string Username,
    [param: Required, StringLength(30, MinimumLength = 3)] string DisplayName,
    [param: Required, EmailAddress, StringLength(320)] string Email,
    [param: Required, StringLength(128, MinimumLength = 8)] string Password);
