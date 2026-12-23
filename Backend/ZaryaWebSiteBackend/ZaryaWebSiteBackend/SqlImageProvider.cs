// Модуль SqlImageProvider.cs — поиск доступного изображения через представление SQL.
using ZaryaWebSite.Application.Interfaces;
using ZaryaWebSite.StorageProvider;

namespace ZaryaWebSite.WebApi;

// Класс SqlImageProvider — поиск доступного изображения через представление SQL.
// Зависимости: publications — поставщик данных публикаций; files — доступ к файлам.
internal sealed class SqlImageProvider(SqlPublicationStore publications, ImageProvider.ImageProvider files) : IImageProvider
{
    // GetImagePath — находит путь к файлу изображения по идентификатору.
    // Вход: id — ключ искомого объекта.
    // Результат: string? или null при отсутствии данных.
    public async Task<string?> GetImagePath(string id)
    {
        var key = await publications.GetPublicImageKeyAsync(id);
        return key is null ? null : files.GetStoredImagePath(key);
    }

    // SaveImage — отклоняет попытку сохранить файл без регистрации в медиатеке.
    // Вход: id — ключ искомого объекта; image — содержимое изображения; extension — расширение файла.
    // Результат: исключение NotSupportedException.
    public Task SaveImage(int id, Stream image, string extension) =>
        throw new NotSupportedException("SQL media writes require a registered asset.");
}
