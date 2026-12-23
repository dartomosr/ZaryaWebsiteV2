// Модуль AdminUsersController.cs — управление ролями и пользователями.
using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс AdminUsersController — управление ролями и пользователями.
// Зависимости: antiforgery — проверка защитного токена; keycloak — управление внешними аккаунтами; services — получение зависимостей приложения; configuration — настройки приложения.
[ApiController]
[Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
public sealed class AdminUsersController(IAntiforgery antiforgery, KeycloakAdminClient keycloak,
    IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly SqlWebsiteFeatures? store = services.GetService<SqlWebsiteFeatures>();
    private readonly AccountOperationStore? operations = services.GetService<AccountOperationStore>();
    private readonly AccountSecondFactorStore? factors = services.GetService<AccountSecondFactorStore>();

    // List — загружает список с заданными ограничениями (GET api/admin/users).
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/admin/users")]
    public async Task<IActionResult> List(int page = 1, int pageSize = 20, CancellationToken cancellationToken = default)
    {
        if (!CanAdmin()) return Forbid();
        if (store is null) return Unavailable();
        if (page < 1 || pageSize is < 1 or > 50) return BadRequest(new { code = "invalid_pagination" });
        try
        {
            var users = await keycloak.ListUsersAsync((page - 1) * pageSize, pageSize + 1, cancellationToken);
            var items = new List<object>(users.Length);
            foreach (var user in users.Take(pageSize)) items.Add(await ToRecord(user, cancellationToken));
            Response.Headers.CacheControl = "no-store";
            return Ok(new { items, page, pageSize, nextPage = users.Length > pageSize ? page + 1 : (int?)null });
        }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // Get — получает запрошенную запись (GET api/admin/users/{userId}).
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpGet("api/admin/users/{userId}")]
    public async Task<IActionResult> Get(string userId, CancellationToken cancellationToken)
    {
        if (!CanAdmin()) return Forbid();
        if (store is null) return Unavailable();
        try { Response.Headers.CacheControl = "no-store"; return Ok(await ToRecord(await keycloak.GetUserAsync(userId, cancellationToken), cancellationToken)); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // ChangeRole — меняет роль выбранного пользователя (PUT api/admin/users/{userId}/role).
    // Вход: userId — ключ пользователя; request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPut("api/admin/users/{userId}/role")]
    public async Task<IActionResult> ChangeRole(string userId, [FromBody] RoleRequest request, CancellationToken cancellationToken)
    {
        if (!CanAdmin()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (store is null) return Unavailable();
        var currentRole = SessionSnapshot.ReadProfile(User)?.Role;
        if (currentRole is not ("admin" or "owner")) return Forbid();
        try
        {
            var target = await keycloak.GetUserAsync(userId, cancellationToken);
            var targetRoles = await keycloak.GetRealmRoleNamesAsync(userId, cancellationToken);
            var targetRole = Role(targetRoles);
            if (targetRole == "owner" || currentRole == "admin" && targetRole == "admin") return Conflict(new { code = "role_change_not_allowed" });
            if (currentRole == "admin" && request.Role == "admin") return Forbid();
            if (request.Role is "admin" or "moderator")
            {
                if (!target.EmailVerified) return UnprocessableEntity(new { code = "email_verification_required" });
                if (!await keycloak.HasTotpAsync(userId, cancellationToken)) return Conflict(new { code = "two_factor_setup_required" });
            }
            await keycloak.SetRoleAsync(userId, request.Role == "user" ? null : request.Role, cancellationToken);
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (!string.IsNullOrWhiteSpace(issuer)) await store.SyncRoleIfPresentAsync(issuer, userId, request.Role, cancellationToken);
            services.GetRequiredService<SessionTicketStore>().RevokeUserSessions(userId);
            return Ok(await ToRecord(await keycloak.GetUserAsync(userId, cancellationToken), cancellationToken));
        }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // StartPasswordRecovery — запускает восстановление пароля (POST api/admin/users/{userId}/password-recovery).
    // Вход: userId — ключ пользователя; request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/admin/users/{userId}/password-recovery")]
    public async Task<IActionResult> StartPasswordRecovery(string userId, [FromBody] PasswordRecoveryRequest request, CancellationToken cancellationToken)
    {
        if (!CanAdmin()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (operations is null || factors is null) return Unavailable();
        if (request.UserEmailOwnershipVerified != true) return UnprocessableEntity(new { code = "email_ownership_not_verified" });
        try
        {
            var user = await keycloak.GetUserAsync(userId, cancellationToken);
            if (!user.EmailVerified) return Conflict(new { code = "target_email_unverified" });
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            var targetRole = Role(await keycloak.GetRealmRoleNamesAsync(userId, cancellationToken));
            await store!.EnsureAccountAsync(issuer, userId, targetRole, user.FirstName ?? user.Username, cancellationToken);
            var account = await factors.GetUserIdAsync(issuer, userId, cancellationToken);
            var actor = SessionSnapshot.ReadProfile(User);
            long? requestedBy = actor is null ? null : await factors.GetUserIdAsync(issuer, actor.Id, cancellationToken);
            await operations.CreateTokenAsync(account, "password-recovery", user.Email, cancellationToken,
                requestedBy: requestedBy, lifetimeMinutes: 30);
            Response.Headers.CacheControl = "no-store";
            return Accepted();
        }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // StartTwoFactorRecovery — начинает восстановление второго фактора.
    // Вход: userId — ключ пользователя; request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/admin/users/{userId}/2fa-recovery")]
    public async Task<IActionResult> StartTwoFactorRecovery(string userId, [FromBody] TwoFactorRecoveryRequest request, CancellationToken cancellationToken)
    {
        if (!CanAdmin()) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (operations is null || factors is null) return Unavailable();
        if (request.UserEmailOwnershipVerified != true) return UnprocessableEntity(new { code = "email_ownership_not_verified" });
        try
        {
            var target = await keycloak.GetUserAsync(userId, cancellationToken);
            var targetRole = Role(await keycloak.GetRealmRoleNamesAsync(userId, cancellationToken));
            var actor = SessionSnapshot.ReadProfile(User);
            if (!target.EmailVerified) return Conflict(new { code = "target_email_unverified" });
            if (targetRole == "owner" || targetRole != "user" && actor?.Role != "owner") return Forbid();
            if (targetRole != "user")
            {
                if (request.Proof is null || actor?.Role != "owner") return Forbid();
                var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
                if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
                var actorAccount = await factors.GetUserIdAsync(issuer, actor.Id, cancellationToken);
                try { await factors.VerifyAndConsumeAsync(actorAccount, request.Proof.Method, request.Proof.Code, cancellationToken); }
                catch (FeatureStoreException) { return Forbid(); }
            }
            var configuredIssuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(configuredIssuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            await store!.EnsureAccountAsync(configuredIssuer, userId, targetRole, target.FirstName ?? target.Username, cancellationToken);
            var account = await factors.GetUserIdAsync(configuredIssuer, userId, cancellationToken);
            long? actorId = actor is null ? null : await factors.GetUserIdAsync(configuredIssuer, actor.Id, cancellationToken);
            await operations.CreateTokenAsync(account, "assisted-2fa-recovery", target.Email, cancellationToken,
                requestedBy: actorId, lifetimeMinutes: 30);
            Response.Headers.CacheControl = "no-store";
            return Accepted();
        }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // ToRecord — формирует представление запись для клиента.
    // Вход: user — данные пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: object.
    private async Task<object> ToRecord(KeycloakAdminClient.KeycloakDirectoryUser user, CancellationToken cancellationToken)
    {
        var roleNames = await keycloak.GetRealmRoleNamesAsync(user.Id, cancellationToken);
        var role = Role(roleNames);
        var twoFactor = await keycloak.HasTotpAsync(user.Id, cancellationToken);
        var restriction = await store!.GetCommentRestrictionAsync(user.Id, cancellationToken);
        var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
        var displayName = !string.IsNullOrWhiteSpace(issuer)
            ? await store.GetAccountDisplayNameAsync(issuer, user.Id, cancellationToken)
            : null;
        if (string.IsNullOrWhiteSpace(displayName) && user.Attributes?.TryGetValue("displayName", out var names) == true &&
            names.ValueKind == System.Text.Json.JsonValueKind.Array && names.GetArrayLength() > 0)
            displayName = names[0].GetString();
        if (string.IsNullOrWhiteSpace(displayName)) displayName = user.FirstName;
        if (string.IsNullOrWhiteSpace(displayName)) displayName = user.Username;
        return new
        {
            id = user.Id,
            username = user.Username,
            displayName,
            email = user.Email,
            emailVerified = user.EmailVerified,
            role,
            twoFactorEnabled = twoFactor,
            commentingRestriction = restriction.Restriction,
            commentingBanEndsAt = restriction.EndsAt
        };
    }

    // CanAdmin — проверяет полномочия администратора.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private bool CanAdmin() => SessionSnapshot.ReadProfile(User)?.Role is "admin" or "owner";
    // Unavailable — возвращает ответ о недоступности требуемой службы.
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private IActionResult Unavailable() => StatusCode(503, new { code = "sql_storage_required" });
    // Role — определяет уровень доступа пользователя.
    // Вход: roles — набор полномочий.
    // Результат: string.
    private static string Role(IEnumerable<string> roles) => new[] { "owner", "admin", "moderator" }.FirstOrDefault(role => roles.Contains(role, StringComparer.Ordinal)) ?? "user";
    // IsValidRequestAsync — проверяет защитный токен запроса.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> IsValidRequestAsync() => (!Request.Headers.TryGetValue("Origin", out var origin) || string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) && await antiforgery.IsRequestValidAsync(HttpContext);
    // Запись RoleRequest — поля запроса (AdminUsers).
    // Поля: Role.
    public sealed record RoleRequest([param: Required, RegularExpression("^(user|moderator|admin)$")] string Role);
    // Запись PasswordRecoveryRequest — поля запроса (AdminUsers).
    // Поля: UserEmailOwnershipVerified.
    public sealed record PasswordRecoveryRequest(bool? UserEmailOwnershipVerified);
    // Запись TwoFactorRecoveryRequest — поля запроса (AdminUsers).
    // Поля: UserEmailOwnershipVerified, Proof.
    public sealed record TwoFactorRecoveryRequest(bool? UserEmailOwnershipVerified, RecoveryProof? Proof);
    // Запись RecoveryProof — данные для обмена (AdminUsers).
    // Поля: Method, Code.
    public sealed record RecoveryProof([param: Required, RegularExpression("^(totp|recovery_code)$")] string Method,
        [param: Required, StringLength(128, MinimumLength = 1)] string Code);
}
