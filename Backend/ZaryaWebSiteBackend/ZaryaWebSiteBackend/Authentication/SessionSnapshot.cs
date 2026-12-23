// Модуль SessionSnapshot.cs — операции раздела Authentication.
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Text.RegularExpressions;

namespace ZaryaWebSite.WebApi.Authentication;

// Запись SessionSnapshot — данные для обмена (SessionSnapshot).
// Поля: State, User, Capabilities, ExpiresAt, NextStep.
internal record SessionSnapshot(
    string State, UserProfile? User, Capabilities Capabilities, DateTime? ExpiresAt, string? NextStep)
{
    private static readonly Capabilities NoAccess = new(false, false, false, false, false);

    // FromPrincipal — извлекает профиль из утверждений текущей личности.
    // Вход: principal — Principal; expiresAt — момент окончания ограничения.
    // Результат: SessionSnapshot.
    internal static SessionSnapshot FromPrincipal(ClaimsPrincipal principal, DateTimeOffset? expiresAt)
    {
        var profile = ReadProfile(principal);
        if (profile is null)
        {
            return new("anonymous", null, NoAccess, null, null);
        }

        if (!profile.EmailVerified)
        {
            return new("email_verification_required", profile, NoAccess, expiresAt?.UtcDateTime, "verify_email");
        }

        if (principal.HasClaim("zarya_2fa_pending", "true"))
        {
            return new("two_factor_required", profile, NoAccess, expiresAt?.UtcDateTime, "enter_2fa");
        }

        if (profile.Role != "user" && !profile.TwoFactorEnabled)
        {
            return new("two_factor_setup_required", profile, NoAccess, expiresAt?.UtcDateTime, "setup_2fa");
        }

        var canUseCms = profile.Role is "admin" or "owner";
        var canModerate = profile.Role != "user";
        return new("active", profile, new(true, true, canUseCms, canModerate, canUseCms), expiresAt?.UtcDateTime, null);
    }

    // ReadProfile — извлекает профиль из утверждений сеанса.
    // Вход: principal — Principal.
    // Результат: UserProfile? или null при отсутствии данных.
    internal static UserProfile? ReadProfile(ClaimsPrincipal principal)
    {
        var id = principal.FindFirstValue("sub");
        var username = principal.FindFirstValue("preferred_username");
        var email = principal.FindFirstValue("email");
        if (principal.Identity?.IsAuthenticated != true ||
            id is not { Length: >= 1 and <= 128 } || username is null ||
            !Regex.IsMatch(username, @"\A[A-Za-z0-9_]{3,30}\z") ||
            email is null || !new EmailAddressAttribute().IsValid(email))
        {
            return null;
        }

        var displayName = principal.FindFirstValue("name")?.Trim();
        var roles = principal.FindAll("zarya_roles").Select(claim => claim.Value).ToHashSet(StringComparer.Ordinal);
        var role = new[] { "owner", "admin", "moderator" }.FirstOrDefault(roles.Contains) ?? "user";
        return new(
            id,
            username,
            displayName is { Length: >= 3 and <= 30 } ? displayName : username,
            email,
            bool.TryParse(principal.FindFirstValue("email_verified"), out var verified) && verified,
            role,
            principal.HasClaim("amr", "otp") || principal.HasClaim("zarya_2fa_enabled", "true"),
            null);
    }
}

// Запись UserProfile — данные для обмена (SessionSnapshot).
// Поля: Id, Username, DisplayName, Email, EmailVerified, Role, TwoFactorEnabled, AvatarUrl, PendingEmail.
internal record UserProfile(
    string Id, string Username, string DisplayName, string Email, bool EmailVerified, string Role,
    bool TwoFactorEnabled, string? AvatarUrl, string? PendingEmail = null);

// Запись Capabilities — данные для обмена (SessionSnapshot).
// Поля: CanComment, CanReact, CanUseCms, CanModerate, CanManageUsers.
internal record Capabilities(
    bool CanComment, bool CanReact, bool CanUseCms, bool CanModerate, bool CanManageUsers);
