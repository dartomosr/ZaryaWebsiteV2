// Модуль MediaController.cs — медиатека.
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ZaryaWebSite.WebApi.Authentication;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс MediaController — медиатека.
// Зависимости: antiforgery — проверка защитного токена; services — получение зависимостей приложения; configuration — настройки приложения.
[ApiController]
public sealed class MediaController(IAntiforgery antiforgery, IServiceProvider services, IConfiguration configuration) : ControllerBase
{
    private readonly SqlWebsiteFeatures? store = services.GetService<SqlWebsiteFeatures>();

    // List — загружает список с заданными ограничениями (GET api/cms/media).
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/media")]
    public async Task<IActionResult> List(int page = 1, int pageSize = 20, CancellationToken cancellationToken = default)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return ServiceUnavailable();
        if (page < 1 || pageSize is < 1 or > 50) return BadRequest(new { code = "invalid_pagination" });
        var rows = await store.ListMediaAsync(page, pageSize, cancellationToken);
        Response.Headers.CacheControl = "no-store";
        return Ok(new { items = rows.Take(pageSize).Select(ToResponse), page, pageSize,
            nextPage = rows.Length > pageSize ? page + 1 : (int?)null });
    }

    // Get — получает запрошенную запись (GET api/cms/media/{mediaId}).
    // Вход: mediaId — ключ для поиска media; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/media/{mediaId}")]
    public async Task<IActionResult> Get(string mediaId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return ServiceUnavailable();
        var row = await store.GetMediaAsync(mediaId, cancellationToken);
        if (row is null) return NotFound();
        Response.Headers.CacheControl = "no-store";
        return Ok(ToResponse(row));
    }

    // GetContent — получает содержимое материала (GET api/cms/media/{mediaId}/content).
    // Вход: mediaId — ключ для поиска media; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/media/{mediaId}/content")]
    public async Task<IActionResult> GetContent(string mediaId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return ServiceUnavailable();
        var row = await store.GetMediaAsync(mediaId, cancellationToken);
        if (row is null) return NotFound();
        var path = ResolveImagePath(row.StorageKey);
        if (path is null || !System.IO.File.Exists(path)) return NotFound();
        Response.Headers.CacheControl = "no-store";
        return PhysicalFile(path, row.MimeType);
    }

    // References — показывает материалы, в которых используется файл (GET api/cms/media/{mediaId}/references).
    // Вход: mediaId — ключ для поиска media; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpGet("api/cms/media/{mediaId}/references")]
    public async Task<IActionResult> References(string mediaId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return ServiceUnavailable();
        if (await store.GetMediaAsync(mediaId, cancellationToken) is null) return NotFound();
        return Ok(new { items = await store.GetMediaReferencesAsync(mediaId, cancellationToken) });
    }

    // Delete — удаляет выбранную запись (DELETE api/cms/media/{mediaId}).
    // Вход: mediaId — ключ для поиска media; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpDelete("api/cms/media/{mediaId}")]
    public async Task<IActionResult> Delete(string mediaId, CancellationToken cancellationToken)
    {
        if (!CanEdit()) return Forbid();
        if (store is null) return ServiceUnavailable();
        if (!await IsValidRequestAsync()) return Forbid();
        try
        {
            var key = await store.DeleteMediaAsync(mediaId, cancellationToken);
            if (key is null) return NotFound();
            var path = ResolveImagePath(key);
            if (path is not null && System.IO.File.Exists(path)) System.IO.File.Delete(path);
            Response.Headers.CacheControl = "no-store";
            return NoContent();
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }
    // Upload — принимает файл и сохраняет сведения о нём (POST api/cms/media).
    // Вход: file — выбранный файл; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    [Authorize(Policy = WebsiteAuthentication.ActiveAccount)]
    [HttpPost("api/cms/media")]
    [RequestSizeLimit(5 * 1024 * 1024 + 64 * 1024)]
    public async Task<IActionResult> Upload([FromForm] IFormFile? file, CancellationToken cancellationToken)
    {
        if (store is null) return StatusCode(503, new { code = "sql_storage_required" });
        if (SessionSnapshot.ReadProfile(User)?.Role is not ("admin" or "owner")) return Forbid();
        if (!await IsValidRequestAsync()) return Forbid();
        if (file is null || file.Length == 0) return BadRequest(new { code = "file_required" });
        if (file.Length > 5 * 1024 * 1024) return StatusCode(413, new { code = "file_too_large" });

        await using var input = file.OpenReadStream();
        using var memory = new MemoryStream((int)file.Length);
        await input.CopyToAsync(memory, cancellationToken);
        var bytes = memory.ToArray();
        if (bytes.Length > 5 * 1024 * 1024) return StatusCode(413, new { code = "file_too_large" });
        var mime = DetectMime(bytes);
        if (mime is null) return UnprocessableEntity(new { code = "unsupported_image_type" });

        try
        {
            var profile = SessionSnapshot.ReadProfile(User)!;
            var authority = configuration["Keycloak:Authority"]?.TrimEnd('/');
            var imageRoot = configuration["ImageStorage:Path"];
            if (string.IsNullOrWhiteSpace(authority) || string.IsNullOrWhiteSpace(imageRoot))
                return StatusCode(503, new { code = "media_storage_not_configured" });
            var role = profile.Role;
            var userId = await store.EnsureAccountAsync(authority, profile.Id, role, profile.DisplayName, cancellationToken);
            var asset = await store.UploadMediaAsync(imageRoot, file.FileName, mime, bytes, userId, cancellationToken);
            Response.Headers.CacheControl = "no-store";
            return Created(Url.Link(ImagesController.PublicImageRoute, new { id = asset.Id }), new
            {
                id = asset.Id,
                url = Url.Link(ImagesController.PublicImageRoute, new { id = asset.Id }),
                fileName = asset.OriginalFileName,
                mimeType = asset.MimeType,
                sizeBytes = asset.SizeBytes,
                createdAt = DateTimeOffset.UtcNow,
                usageCount = 0
            });
        }
        catch (FeatureStoreException error) { return StatusCode(error.StatusCode, new { code = error.Message }); }
    }

    // DetectMime — определяет тип содержимого по сигнатуре файла.
    // Вход: data — данные для обработки.
    // Результат: string? или null при отсутствии данных.
    private static string? DetectMime(ReadOnlySpan<byte> data)
    {
        if (data.Length >= 3 && data[0] == 0xff && data[1] == 0xd8 && data[2] == 0xff) return "image/jpeg";
        if (data.Length >= 8 && data[..8].SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })) return "image/png";
        if (data.Length >= 12 && data[..4].SequenceEqual("RIFF"u8) && data.Slice(8, 4).SequenceEqual("WEBP"u8)) return "image/webp";
        return null;
    }

    // CanEdit — проверяет право редактирования материала.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private bool CanEdit() => SessionSnapshot.ReadProfile(User)?.Role is "admin" or "owner";

    // ToResponse — преобразует внутреннюю запись в контракт ответа.
    // Вход: row — строка выборки.
    // Результат: object.
    private object ToResponse(FeatureMediaRecord row) => new
    {
        id = row.Id,
        url = Url.Link(ImagesController.PublicImageRoute, new { id = row.Id }),
        fileName = row.FileName,
        mimeType = row.MimeType,
        sizeBytes = row.SizeBytes,
        createdAt = new DateTimeOffset(DateTime.SpecifyKind(row.CreatedAt, DateTimeKind.Utc)),
        usageCount = row.UsageCount
    };

    // ResolveImagePath — определяет путь к изображению.
    // Вход: storageKey — Storage Key.
    // Результат: string? или null при отсутствии данных.
    private string? ResolveImagePath(string storageKey)
    {
        var root = configuration["ImageStorage:Path"];
        if (string.IsNullOrWhiteSpace(root)) return null;
        var full = Path.GetFullPath(Path.Combine(root, storageKey));
        var prefix = Path.GetFullPath(root) + Path.DirectorySeparatorChar;
        return full.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) ? full : null;
    }

    // ServiceUnavailable — сообщает о недоступности требуемой службы.
    // Вход: нет параметров.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
    private IActionResult ServiceUnavailable() => StatusCode(503, new { code = "sql_storage_required" });

    // IsValidRequestAsync — проверяет защитный токен запроса.
    // Вход: нет параметров.
    // Результат: true при выполнении условия, иначе false.
    private async Task<bool> IsValidRequestAsync()
    {
        if (Request.Headers.TryGetValue("Origin", out var origin) &&
            !string.Equals(origin, $"{Request.Scheme}://{Request.Host}", StringComparison.OrdinalIgnoreCase)) return false;
        return await antiforgery.IsRequestValidAsync(HttpContext);
    }
}
