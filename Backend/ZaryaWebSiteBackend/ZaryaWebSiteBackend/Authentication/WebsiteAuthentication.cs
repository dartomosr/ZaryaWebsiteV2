// Модуль WebsiteAuthentication.cs — настройка схем входа и политик доступа.
using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

namespace ZaryaWebSite.WebApi.Authentication;

// Класс WebsiteAuthentication — настройка схем входа и политик доступа.
internal static class WebsiteAuthentication
{
    internal const string KeycloakScheme = "Keycloak";
    internal const string CookieScheme = CookieAuthenticationDefaults.AuthenticationScheme;
    internal const string CsrfCookie = "zarya_csrf";
    internal const string ActiveAccount = "ActiveAccount";
    internal const string LoginRateLimit = "Login";
    internal const string LoginPage = "/login";

    // AddWebsiteAuthentication — регистрирует схемы входа и политики доступа.
    // Вход: services — получение зависимостей приложения; configuration — настройки приложения; environment — среда выполнения.
    // Результат: значение не возвращается.
    internal static void AddWebsiteAuthentication(
        this IServiceCollection services, IConfiguration configuration, IWebHostEnvironment environment)
    {
        var development = environment.IsDevelopment();
        var securePolicy = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;

        services.AddAntiforgery(options =>
        {
            options.HeaderName = "X-CSRF-Token";
            options.Cookie.Name = CsrfCookie;
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = securePolicy;
            options.Cookie.Path = "/";
        });

        services.AddMemoryCache();
        services.AddSingleton<SessionTicketStore>();
        services.AddSingleton<ITicketStore>(provider => provider.GetRequiredService<SessionTicketStore>());
        services.AddOptions<CookieAuthenticationOptions>(CookieScheme)
            .Configure<ITicketStore>((options, store) => options.SessionStore = store);

        var auth = services.AddAuthentication(CookieScheme).AddCookie(options =>
        {
            options.Cookie.Name = "zarya_session";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = securePolicy;
            options.ExpireTimeSpan = TimeSpan.FromMinutes(30);
            options.SlidingExpiration = false;
        });

        var keycloak = configuration.GetSection("Keycloak");
        if (keycloak.Exists())
        {
            var authority = keycloak["Authority"];
            var clientId = keycloak["ClientId"];
            var clientSecret = keycloak["ClientSecret"];
            if (!Uri.TryCreate(authority, UriKind.Absolute, out var issuer) ||
                !(issuer.Scheme == Uri.UriSchemeHttps ||
                  development && issuer.Scheme == Uri.UriSchemeHttp && issuer.IsLoopback) ||
                issuer.UserInfo.Length != 0 || issuer.Query.Length != 0 || issuer.Fragment.Length != 0 ||
                string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(clientSecret))
            {
                throw new InvalidOperationException("Set Keycloak Authority, ClientId and ClientSecret for an OIDC client.");
            }

            auth.AddOpenIdConnect(KeycloakScheme, options =>
            {
                options.Authority = issuer.AbsoluteUri.TrimEnd('/');
                options.ClientId = clientId;
                options.ClientSecret = clientSecret;
                options.SignInScheme = CookieScheme;
                options.CallbackPath = "/api/auth/callback";
                options.RequireHttpsMetadata = issuer.Scheme == Uri.UriSchemeHttps;
                options.ResponseType = OpenIdConnectResponseType.Code;
                options.ResponseMode = OpenIdConnectResponseMode.Query;
                options.AuthenticationMethod = OpenIdConnectRedirectBehavior.RedirectGet;
                options.UsePkce = true;
                options.UseTokenLifetime = true;
                options.SaveTokens = false;
                options.MapInboundClaims = false;
                options.Scope.Add("email");
                options.CorrelationCookie.SameSite = SameSiteMode.Lax;
                options.CorrelationCookie.SecurePolicy = securePolicy;
                options.NonceCookie.SameSite = SameSiteMode.Lax;
                options.NonceCookie.SecurePolicy = securePolicy;
                options.Events.OnRedirectToIdentityProvider = context =>
                {
                    context.ProtocolMessage.Prompt = "login";
                    return Task.CompletedTask;
                };
                options.Events.OnTokenValidated = context =>
                {
                    if (context.Principal?.Identity is not ClaimsIdentity identity ||
                        SessionSnapshot.ReadProfile(context.Principal) is not { } profile)
                    {
                        context.Fail("The provider profile does not meet the website requirements.");
                    }
                    else
                    {
                        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, profile.Id));
                    }

                    return Task.CompletedTask;
                };
                options.Events.OnTicketReceived = async context =>
                {
                    context.Response.OnStarting(() =>
                    {
                        context.Response.Headers.CacheControl = "no-store";
                        return Task.CompletedTask;
                    });
                    var existing = await context.HttpContext.AuthenticateAsync(CookieScheme);
                    if (existing.Succeeded)
                    {
                        context.HandleResponse();
                        context.Response.Redirect(LoginPage);
                        return;
                    }

                    if (context.Principal?.Identity is ClaimsIdentity identity && SessionSnapshot.ReadProfile(context.Principal) is { } profile)
                    {
                        identity.AddClaim(new Claim("zarya_session_binding", Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32))));
                        var featureStore = context.HttpContext.RequestServices.GetService<SqlWebsiteFeatures>();
                        var factorStore = context.HttpContext.RequestServices.GetService<AccountSecondFactorStore>();
                        var configuredIssuer = context.HttpContext.RequestServices.GetRequiredService<IConfiguration>()["Keycloak:Authority"]?.TrimEnd('/');
                        if (featureStore is not null && factorStore is not null && !string.IsNullOrWhiteSpace(configuredIssuer))
                        {
                            var role = identity.FindAll("zarya_roles").Select(claim => claim.Value)
                                .FirstOrDefault(value => value is "owner" or "admin" or "moderator") ?? "user";
                            await featureStore.EnsureAccountAsync(configuredIssuer, profile.Id, role, profile.DisplayName, context.HttpContext.RequestAborted);
                            var accountId = await factorStore.GetUserIdAsync(configuredIssuer, profile.Id, context.HttpContext.RequestAborted);
                            if (accountId > 0 && await factorStore.IsEnabledAsync(accountId, context.HttpContext.RequestAborted))
                            {
                                identity.AddClaim(new Claim("zarya_2fa_enabled", "true"));
                                identity.AddClaim(new Claim("zarya_2fa_pending", "true"));
                            }
                        }
                    }

                    context.Response.Cookies.Delete(CsrfCookie, new CookieOptions { Path = "/" });
                    var maximum = DateTimeOffset.UtcNow.AddMinutes(30);
                    if (context.Properties!.ExpiresUtc is not { } expiry || expiry > maximum)
                    {
                        context.Properties.ExpiresUtc = maximum;
                    }
                };
                options.Events.OnRemoteFailure = context =>
                {
                    context.HandleResponse();
                    context.Response.Headers.CacheControl = "no-store";
                    context.Response.Redirect(LoginPage + "?error=keycloak");
                    return Task.CompletedTask;
                };
            });
        }

        services.AddAuthorization(options => options.AddPolicy(ActiveAccount, policy => policy
            .RequireAuthenticatedUser()
            .RequireAssertion(context => SessionSnapshot.FromPrincipal(context.User, null).State == "active")));
        services.AddRateLimiter(options =>
        {
            options.AddPolicy(LoginRateLimit, context => RateLimitPartition.GetFixedWindowLimiter(
                context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = 20,
                    Window = TimeSpan.FromMinutes(1)
                }));
            options.OnRejected = (context, _) =>
            {
                var seconds = context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var delay)
                    ? Math.Max(1, (int)Math.Ceiling(delay.TotalSeconds))
                    : 60;
                context.HttpContext.Response.Headers.RetryAfter = seconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
                return new ValueTask(ApiErrors.WriteAsync(context.HttpContext, StatusCodes.Status429TooManyRequests));
            };
        });
    }
}
