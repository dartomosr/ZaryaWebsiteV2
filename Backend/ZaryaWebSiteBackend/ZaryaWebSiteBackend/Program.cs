using ZaryaWebSite.Application.Interfaces;
using ZaryaWebSite.Application.News.Get;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi;

public class Program
{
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

        builder.Services.AddCors(options =>
        {
            options.AddPolicy("Frontend", policy =>
            {
                policy.WithOrigins("http://127.0.0.1:5173")
                      .AllowAnyHeader()
                      .AllowAnyMethod();
            });
        });

        builder.Services.AddScoped<IStorageProvider>(services =>
        {
            var configuration = services.GetRequiredService<IConfiguration>();
            var newsFilePath = Path.GetFullPath(configuration["NewsStorage:Path"]!, AppContext.BaseDirectory);
            var updatesFilePath = Path.GetFullPath(configuration["UpdatesStorage:Path"]!, AppContext.BaseDirectory);
            return new StorageProvider.JsonProvider(newsFilePath, updatesFilePath);
        });
        builder.Services.AddScoped<IImageProvider, ImageProvider.ImageProvider>();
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
        app.UseAuthorization();
        app.UseRateLimiter();
        app.MapControllers();

        app.Run();
    }
}
