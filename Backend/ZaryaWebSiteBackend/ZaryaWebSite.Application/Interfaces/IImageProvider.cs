// Модуль IImageProvider.cs — операции раздела Interfaces.
namespace ZaryaWebSite.Application.Interfaces;

// Интерфейс IImageProvider — представление данных I изображение Provider.
public interface IImageProvider
{
    // GetImagePath — находит путь к файлу изображения по идентификатору.
    // Вход: id — ключ искомого объекта.
    // Результат: string? или null при отсутствии данных.
    Task<string?> GetImagePath(string id);

    // SaveImage — обрабатывает попытку записи изображения.
    // Вход: id — ключ искомого объекта; image — содержимое изображения; extension — расширение файла.
    // Результат: задача без возвращаемого значения.
    Task SaveImage(int id, Stream image, string extension);
}
