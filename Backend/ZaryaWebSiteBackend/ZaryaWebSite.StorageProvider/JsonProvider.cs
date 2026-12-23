// Модуль JsonProvider.cs — чтение ленты и публикаций из JSON.
using System.Globalization;
using ZaryaWebSite.Application.Interfaces;
using ZaryaWebSite.Application.Updates.Get;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.StorageProvider;

// Класс JsonProvider — чтение ленты и публикаций из JSON.
// Зависимости: newsFilePath — путь к файлу новостей; updatesFilePath — путь к файлу выпусков.
public class JsonProvider(string newsFilePath, string updatesFilePath) : IStorageProvider
{
    // GetNewsByIdAsync — ищет публичную новость по идентификатору.
    // Вход: id — ключ искомого объекта.
    // Результат: News? или null при отсутствии данных.
    public async Task<News?> GetNewsByIdAsync(string id)
    {
        var news = await PublicationJson.ReadAsync<News>(newsFilePath);
        var now = DateTimeOffset.UtcNow;
        var item = news.Find(item => item.Id == id && IsVisible(item.IsPublished, item.PublishedAt, now));
        if (item is not null)
            item.CoverImageId ??= LegacyCoverId(item.Id);
        return item;
    }

    // GetNewsAsync — возвращает страницу видимых новостей в порядке публикации.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: IReadOnlyCollection<News>.
    public async Task<IReadOnlyCollection<News>> GetNewsAsync(int page, int pageSize)
    {
        var news = await PublicationJson.ReadAsync<News>(newsFilePath);
        var now = DateTimeOffset.UtcNow;
        var items = news
            .Where(item => IsVisible(item.IsPublished, item.PublishedAt, now))
            .OrderByDescending(item => item.PublishedAt)
            .ThenBy(item => item.Id, StringComparer.Ordinal)
            .Skip(PageOffset(page, pageSize))
            .Take(pageSize)
            .ToArray();
        foreach (var item in items)
            item.CoverImageId ??= LegacyCoverId(item.Id);
        return items;
    }

    // GetUpdateByIdAsync — загружает опубликованный выпуск и его разделы.
    // Вход: id — ключ искомого объекта.
    // Результат: Update? или null при отсутствии данных.
    public async Task<Update?> GetUpdateByIdAsync(string id)
    {
        var updates = await PublicationJson.ReadAsync<Update>(updatesFilePath);
        var now = DateTimeOffset.UtcNow;
        var item = updates.Find(item => item.Id == id && IsVisible(item.IsPublished, item.PublishedAt, now));
        if (item is not null)
            item.CoverImageId ??= LegacyCoverId(item.Id);
        return item;
    }

    // GetUpdatesAsync — загружает страницу обновлений и определяет наличие следующей.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: UpdatesPage.
    public async Task<UpdatesPage> GetUpdatesAsync(int page, int pageSize)
    {
        var updates = await PublicationJson.ReadAsync<Update>(updatesFilePath);
        var now = DateTimeOffset.UtcNow;
        var items = updates
            .Where(item => IsVisible(item.IsPublished, item.PublishedAt, now))
            .OrderByDescending(item => item.PublishedAt)
            .ThenBy(item => item.Id, StringComparer.Ordinal)
            .Skip(PageOffset(page, pageSize))
            .Take(pageSize + 1)
            .ToArray();

        foreach (var item in items)
            item.CoverImageId ??= LegacyCoverId(item.Id);
        return items.Length > pageSize && page < int.MaxValue
            ? new UpdatesPage(items[..pageSize], page + 1)
            : new UpdatesPage(items, null);
    }

    // IsVisible — проверяет статус материала и наступление даты публикации.
    // Вход: isPublished — Is Published; publishedAt — Published At; now — время для сравнения сроков.
    // Результат: true при выполнении условия, иначе false.
    private static bool IsVisible(bool isPublished, DateTimeOffset? publishedAt, DateTimeOffset now)
    {
        return isPublished && publishedAt <= now;
    }

    // PageOffset — считает число пропускаемых записей с защитой от переполнения.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: int.
    private static int PageOffset(int page, int pageSize)
    {
        return (int)Math.Min((page - 1L) * pageSize, int.MaxValue);
    }

    // LegacyCoverId — извлекает идентификатор из старого формата ссылки на обложку.
    // Вход: id — ключ искомого объекта.
    // Результат: string? или null при отсутствии данных.
    private static string? LegacyCoverId(string id) =>
        int.TryParse(id, CultureInfo.InvariantCulture, out _) ? id : null;
}
