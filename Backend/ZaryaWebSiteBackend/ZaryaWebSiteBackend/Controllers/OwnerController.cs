// Модуль OwnerController.cs — права владельца.
using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс OwnerController — права владельца.
// Зависимости: antiforgery — проверка защитного токена; keycloak — управление внешними аккаунтами; services — получение зависимостей приложения; configuration — настройки приложения.
[ApiController]
[Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
public sealed class OwnerController(IAntiforgery antiforgery, KeycloakAdminClient keycloak, IServiceProvider services,
    IConfiguration configuration) : ControllerBase
{
    private readonly SqlWebsiteFeatures? store = services.GetService<SqlWebsiteFeatures>();
    private readonly AccountSecondFactorStore? factors = services.GetService<AccountSecondFactorStore>();
    private readonly AccountOperationStore? operations = services.GetService<AccountOperationStore>();
    private readonly KeycloakPasswordVerifier verifier = new(services.GetRequiredService<IHttpClientFactory>(), configuration);

    // Transfer — передаёт полномочия владельца (POST api/owner/transfer).
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [HttpPost("api/owner/transfer")]
    [EnableRateLimiting(WebsiteAuthentication.LoginRateLimit)]
    public async Task<IActionResult> Transfer([FromBody] TransferRequest request, CancellationToken cancellationToken)
    {
        if (!await ValidCsrf()) return Forbid();
        var actor = SessionSnapshot.ReadProfile(User);
        if (actor?.Role != "owner") return Forbid();
        if (store is null || factors is null || operations is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (actor.Id == request.TargetUserId) return Conflict(new { code = "cannot_transfer_ownership_to_self" });
        try
        {
            var target = await keycloak.GetUserAsync(request.TargetUserId, cancellationToken);
            var targetRoles = await keycloak.GetRealmRoleNamesAsync(target.Id, cancellationToken);
            var targetRole = new[] { "admin", "moderator", "user" }.FirstOrDefault(targetRoles.Contains) ?? "user";
            if (!target.EmailVerified) return UnprocessableEntity(new { code = "target_email_unverified" });
            var targetHasNativeTotp = await keycloak.HasTotpAsync(target.Id, cancellationToken);
            var issuer = configuration["Keycloak:Authority"]?.TrimEnd('/');
            if (string.IsNullOrWhiteSpace(issuer)) return StatusCode(503, new { code = "keycloak_not_configured" });
            await store.EnsureAccountAsync(issuer, actor.Id, "owner", actor.DisplayName, cancellationToken);
            await store.EnsureAccountAsync(issuer, target.Id, targetRole, target.FirstName ?? target.Username, cancellationToken);
            var actorAccount = await factors.GetUserIdAsync(issuer, actor.Id, cancellationToken);
            var targetAccount = await factors.GetUserIdAsync(issuer, target.Id, cancellationToken);
            var targetHasAppTotp = await factors.IsEnabledAsync(targetAccount, cancellationToken);
            if (!targetHasNativeTotp && !targetHasAppTotp) return Conflict(new { code = "target_two_factor_required" });

            if (!await verifier.VerifyAsync(actor.Username, request.Password, cancellationToken)) return Unauthorized(new { code = "invalid_credentials" });
            if (await factors.IsEnabledAsync(actorAccount, cancellationToken))
                await factors.VerifyAndConsumeAsync(actorAccount, "totp", request.TotpCode, cancellationToken);
            else if (!await verifier.VerifyAsync(actor.Username, request.Password, cancellationToken, request.TotpCode))
                return Unauthorized(new { code = "invalid_owner_proof" });

            string? previousTargetRole = targetRole == "user" ? null : targetRole;
            try
            {
                await keycloak.SetRoleAsync(target.Id, "owner", cancellationToken);
                await keycloak.SetRoleAsync(actor.Id, null, cancellationToken);
                await operations.TransferOwnershipAsync(actorAccount, targetAccount, cancellationToken);
                var sessions = services.GetRequiredService<SessionTicketStore>();
                sessions.RevokeUserSessions(actor.Id);
                sessions.RevokeUserSessions(target.Id);
            }
            catch
            {
                try
                {
                    await keycloak.SetRoleAsync(actor.Id, "owner", cancellationToken);
                    await keycloak.SetRoleAsync(target.Id, previousTargetRole, cancellationToken);
                }
                catch { /* The operation is reported as unavailable; follow-up role reconciliation is required. */ }
                throw;
            }
            await HttpContext.SignOutAsync(WebsiteAuthentication.CookieScheme);
            Response.Headers.CacheControl = "no-store";
            return NoContent();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
        catch (KeycloakAdminException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // ValidCsrf — проверяет маркер защиты формы.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> ValidCsrf() =>
        (!Request.Headers.TryGetValue("Origin", out var origin) || string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) &&
        await antiforgery.IsRequestValidAsync(HttpContext);

    // Запись TransferRequest — поля запроса (Owner).
    // Поля: TargetUserId, Password, TotpCode.
    public sealed record TransferRequest([param: Required, StringLength(128, MinimumLength = 1)] string TargetUserId,
        [param: Required] string Password, [param: Required, RegularExpression("^[0-9]{6,12}$")] string TotpCode);
}
