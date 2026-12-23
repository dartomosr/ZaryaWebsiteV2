// Модуль IStorageProvider.cs — операции раздела Interfaces.
using ZaryaWebSite.Application.Updates.Get;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.Application.Interfaces;

// Интерфейс IStorageProvider — представление данных I Storage Provider.
public interface IStorageProvider
{
    // GetNewsAsync — возвращает страницу видимых новостей в порядке публикации.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: IReadOnlyCollection<Domain.News>.
    Task<IReadOnlyCollection<Domain.News>> GetNewsAsync(int page, int pageSize);
    // GetNewsByIdAsync — ищет публичную новость по идентификатору.
    // Вход: id — ключ искомого объекта.
    // Результат: Domain.News? или null при отсутствии данных.
    Task<Domain.News?> GetNewsByIdAsync(string id);
    // GetUpdatesAsync — загружает страницу обновлений и определяет наличие следующей.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: UpdatesPage.
    Task<UpdatesPage> GetUpdatesAsync(int page, int pageSize);
    // GetUpdateByIdAsync — загружает опубликованный выпуск и его разделы.
    // Вход: id — ключ искомого объекта.
    // Результат: Update? или null при отсутствии данных.
    Task<Update?> GetUpdateByIdAsync(string id);
}
