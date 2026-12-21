using System.Globalization;
using ZaryaWebSite.Application.Interfaces;
using ZaryaWebSite.Application.Updates.Get;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.StorageProvider;

public class JsonProvider(string newsFilePath, string updatesFilePath) : IStorageProvider
{
    public async Task<News?> GetNewsByIdAsync(string id)
    {
        var news = await PublicationJson.ReadAsync<News>(newsFilePath);
        var now = DateTimeOffset.UtcNow;
        var item = news.Find(item => item.Id == id && IsVisible(item.IsPublished, item.PublishedAt, now));
        if (item is not null)
            item.CoverImageId ??= LegacyCoverId(item.Id);
        return item;
    }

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

    public async Task<Update?> GetUpdateByIdAsync(string id)
    {
        var updates = await PublicationJson.ReadAsync<Update>(updatesFilePath);
        var now = DateTimeOffset.UtcNow;
        var item = updates.Find(item => item.Id == id && IsVisible(item.IsPublished, item.PublishedAt, now));
        if (item is not null)
            item.CoverImageId ??= LegacyCoverId(item.Id);
        return item;
    }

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

    private static bool IsVisible(bool isPublished, DateTimeOffset? publishedAt, DateTimeOffset now)
    {
        return isPublished && publishedAt <= now;
    }

    private static int PageOffset(int page, int pageSize)
    {
        return (int)Math.Min((page - 1L) * pageSize, int.MaxValue);
    }

    private static string? LegacyCoverId(string id) =>
        int.TryParse(id, CultureInfo.InvariantCulture, out _) ? id : null;
}
