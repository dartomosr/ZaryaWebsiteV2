// Модуль Program.cs — настройка зависимостей и запуск приложения.
using ZaryaWebSite.Application.Interfaces;
using ZaryaWebSite.Application.News.Get;
using ZaryaWebSite.WebApi.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authentication;
using ZaryaWebSite.StorageProvider;
using Microsoft.AspNetCore.DataProtection;

namespace ZaryaWebSite.WebApi;

// Класс Program — настройка зависимостей и запуск приложения.
public class Program
{
    // Main — подготавливает службы и запускает процесс.
    // Вход: args — Args.
    // Результат: значение не возвращается.
    public static void Main(string[] args)
    {
        var builder = WebApplication.CreateBuilder(args);
        var imageStoragePath = builder.Configuration["ImageStorage:Path"] ?? Path.Combine("Storage", "Images");
        builder.Configuration["ImageStorage:Path"] = Path.GetFullPath(imageStoragePath, builder.Environment.ContentRootPath);
        builder.Services.AddControllers().ConfigureApiBehaviorOptions(options =>
        {
            options.SuppressMapClientErrors = true;
            options.InvalidModelStateResponseFactory = ApiErrors.InvalidRequest;
        });
        builder.Services.AddOpenApi();
        builder.Services.AddWebsiteAuthentication(builder.Configuration, builder.Environment);
        builder.Services.AddHttpClient(nameof(KeycloakAdminClient));
        builder.Services.AddScoped<KeycloakAdminClient>();
        builder.Services.AddDataProtection()
            .SetApplicationName("ZaryaWebsite")
            .PersistKeysToFileSystem(new DirectoryInfo(Path.GetFullPath(
                builder.Configuration["DataProtection:KeysPath"] ?? Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ZaryaWebsite", "DataProtectionKeys"),
                builder.Environment.ContentRootPath)));

        builder.Services.AddCors(options =>
        {
            options.AddPolicy("Frontend", policy =>
            {
                policy.WithOrigins("http://127.0.0.1:5173")
                      .AllowAnyHeader()
                      .AllowAnyMethod();
            });
        });

        var connection = builder.Configuration.GetConnectionString("ZaryaWebsite");
        if (string.IsNullOrWhiteSpace(connection))
        {
            builder.Services.AddScoped<IStorageProvider>(services =>
            {
                var configuration = services.GetRequiredService<IConfiguration>();
                var newsFilePath = Path.GetFullPath(configuration["NewsStorage:Path"]!, AppContext.BaseDirectory);
                var updatesFilePath = Path.GetFullPath(configuration["UpdatesStorage:Path"]!, AppContext.BaseDirectory);
                return new JsonProvider(newsFilePath, updatesFilePath);
            });
            builder.Services.AddScoped<IImageProvider, ImageProvider.ImageProvider>();
        }
        else
        {
            builder.Services.AddDbContext<PublicationDbContext>(options =>
                options.UseSqlServer(connection, sql => sql.UseCompatibilityLevel(160)));
            builder.Services.AddScoped<SqlPublicationStore>();
            builder.Services.AddScoped<SqlWebsiteFeatures>();
            builder.Services.AddScoped<AccountSecondFactorStore>();
            builder.Services.AddScoped<AccountOperationStore>();
            builder.Services.AddHostedService<ScheduledPublicationWorker>();
            builder.Services.AddScoped<IStorageProvider>(services => services.GetRequiredService<SqlPublicationStore>());
            builder.Services.AddScoped<ImageProvider.ImageProvider>();
            builder.Services.AddScoped<IImageProvider, SqlImageProvider>();
        }
        builder.Services.AddMediatR(cfg => cfg.RegisterServicesFromAssembly(typeof(GetNewsHandler).Assembly));

        var app = builder.Build();

        if (app.Environment.IsDevelopment())
        {
            app.MapOpenApi();
        }

        app.Use(ApiErrors.HandleExceptionsAsync);
        app.UseStatusCodePages(status =>
        {
            var context = status.HttpContext;
            return context.Response.StatusCode is StatusCodes.Status400BadRequest or StatusCodes.Status401Unauthorized
                or StatusCodes.Status403Forbidden or StatusCodes.Status404NotFound
                ? ApiErrors.WriteAsync(context, context.Response.StatusCode)
                : Task.CompletedTask;
        });

        if (!app.Environment.IsDevelopment())
        {
            app.UseHttpsRedirection();
        }

        app.UseAuthentication();
        app.Use(async (context, next) =>
        {
            var profile = SessionSnapshot.ReadProfile(context.User);
            var store = context.RequestServices.GetService<SqlWebsiteFeatures>();
            var issuer = context.RequestServices.GetRequiredService<IConfiguration>()["Keycloak:Authority"]?.TrimEnd('/');
            if (profile is not null && store is not null && !string.IsNullOrWhiteSpace(issuer))
            {
                var role = await store.GetAuthRoleAsync(issuer, profile.Id, context.RequestAborted);
                if (role is not null && role.Status != "active")
                {
                    await context.SignOutAsync(WebsiteAuthentication.CookieScheme);
                    await ApiErrors.WriteAsync(context, StatusCodes.Status401Unauthorized);
                    return;
                }
                if (role is not null && context.User.Identity is System.Security.Claims.ClaimsIdentity identity)
                {
                    // Claims may still be attached to the original principal after
                    // authentication. Clone identities first so role claims belong
                    // to the identities being updated instead of throwing on removal.
                    var refreshedIdentities = context.User.Identities.Select(source =>
                    {
                        var refreshed = new System.Security.Claims.ClaimsIdentity(source);
                        foreach (var oldRole in refreshed.FindAll("zarya_roles").ToArray()) refreshed.RemoveClaim(oldRole);
                        if (ReferenceEquals(source, identity) && role.Role != "user")
                            refreshed.AddClaim(new System.Security.Claims.Claim("zarya_roles", role.Role));
                        return refreshed;
                    });
                    context.User = new System.Security.Claims.ClaimsPrincipal(refreshedIdentities);
                }
            }
            await next();
        });
        app.UseAuthorization();
        app.UseRateLimiter();
        app.MapControllers();
        app.MapGet("/api/auth/callback", (HttpContext context) =>
        {
            context.Response.Headers.CacheControl = "no-store";
            return Results.Redirect("/login?error=keycloak");
        }).WithName("completeKeycloakLogin").WithSummary("Complete login through Keycloak");

        app.Run();
    }
}
