// Модуль ImageProvider.cs — чтение изображений из локального каталога.
using ZaryaWebSite.Application.Interfaces;
using Microsoft.Extensions.Configuration;

namespace ZaryaWebSite.ImageProvider;

// Класс ImageProvider — чтение изображений из локального каталога.
public class ImageProvider : IImageProvider
{
    private readonly string _storagePath;

    // ImageProvider — чтение изображений из локального каталога.
    // Вход: configuration — настройки приложения.
    // Результат: инициализированный экземпляр.
    public ImageProvider(IConfiguration configuration)
    {
        var configuredPath = configuration["ImageStorage:Path"] ?? Path.Combine("Storage", "Images");
        _storagePath = Path.IsPathRooted(configuredPath)
            ? configuredPath
            : Path.Combine(AppContext.BaseDirectory, configuredPath);
    }

    // GetImagePath — находит путь к файлу изображения по идентификатору.
    // Вход: id — ключ искомого объекта.
    // Результат: string? или null при отсутствии данных.
    public Task<string?> GetImagePath(string id)
    {
        if (!Directory.Exists(_storagePath))
        {
            return Task.FromResult<string?>(null);
        }

        var path = Directory.EnumerateFiles(_storagePath).FirstOrDefault(file =>
            string.Equals(Path.GetFileNameWithoutExtension(file), id, StringComparison.Ordinal) &&
            Path.GetExtension(file).ToLowerInvariant() is ".jpg" or ".jpeg" or ".png" or ".webp");

        return Task.FromResult(path);
    }

    // GetStoredImagePath — определяет расположение ранее сохранённого изображения.
    // Вход: key — ключ поиска.
    // Результат: string? или null при отсутствии данных.
    public string? GetStoredImagePath(string key)
    {
        if (key.Length == 0 || key.IndexOfAny(['/', '\\', ':']) >= 0 ||
            Path.GetExtension(key).ToLowerInvariant() is not (".jpg" or ".jpeg" or ".png" or ".webp"))
        {
            return null;
        }

        var path = Path.Combine(_storagePath, key);
        return File.Exists(path) ? path : null;
    }

    // SaveImage — обрабатывает попытку записи изображения.
    // Вход: id — ключ искомого объекта; image — содержимое изображения; extension — расширение файла.
    // Результат: задача без возвращаемого значения.
    public async Task SaveImage(int id, Stream image, string extension)
    {
        ArgumentNullException.ThrowIfNull(image);

        var normalizedExtension = NormalizeExtension(extension);
        Directory.CreateDirectory(_storagePath);

        var imagePath = Path.Combine(_storagePath, $"{id}{normalizedExtension}");
        await using var destination = new FileStream(imagePath, FileMode.Create, FileAccess.Write, FileShare.None);
        await image.CopyToAsync(destination);
    }

    // NormalizeExtension — приводит расширение файла к единому написанию.
    // Вход: extension — расширение файла.
    // Результат: string.
    private static string NormalizeExtension(string extension)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(extension);
        var normalized = extension.StartsWith('.') ? extension : $".{extension}";
        if (normalized.Length < 2 || normalized.Skip(1).Any(character => !char.IsLetterOrDigit(character)))
            throw new ArgumentException("Image extension must contain only letters and digits.", nameof(extension));

        return normalized.ToLowerInvariant();
    }
}
