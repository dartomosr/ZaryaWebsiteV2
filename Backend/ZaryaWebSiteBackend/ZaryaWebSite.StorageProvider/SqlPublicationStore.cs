// Модуль SqlPublicationStore.cs — выборка опубликованных материалов из SQL Server.
using Microsoft.EntityFrameworkCore;
using ZaryaWebSite.Application.Interfaces;
using ZaryaWebSite.Application.Updates.Get;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.StorageProvider;

// Класс PublicationDbContext — представление данных публикацию Db Context.
// Зависимости: options — настройки обработки.
public sealed class PublicationDbContext(DbContextOptions<PublicationDbContext> options) : DbContext(options);

// Класс SqlPublicationStore — выборка опубликованных материалов из SQL Server.
// Зависимости: database — подключение к данным.
public sealed class SqlPublicationStore(PublicationDbContext database) : IStorageProvider
{
    // GetNewsAsync — возвращает страницу видимых новостей в порядке публикации.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: IReadOnlyCollection<News>.
    public async Task<IReadOnlyCollection<News>> GetNewsAsync(int page, int pageSize)
    {
        var items = await database.Database.SqlQuery<NewsCardRow>($"""
            SELECT PublicId, Title, Summary, PublishedAtUtc, COALESCE(CoverImageId, DefaultCoverImageId) AS CoverImageId
            FROM content.v_PublicNews
            ORDER BY PublishedAtUtc DESC, PublicId
            OFFSET {Offset(page, pageSize)} ROWS FETCH NEXT {pageSize} ROWS ONLY
            """).ToListAsync();

        return items.Select(row => new News
        {
            Id = row.PublicId,
            Title = row.Title,
            Summary = row.Summary,
            PublishedAt = Utc(row.PublishedAtUtc),
            CoverImageId = row.CoverImageId
        }).ToArray();
    }

    // GetNewsByIdAsync — ищет публичную новость по идентификатору.
    // Вход: id — ключ искомого объекта.
    // Результат: News? или null при отсутствии данных.
    public async Task<News?> GetNewsByIdAsync(string id)
    {
        var row = await database.Database.SqlQuery<NewsDetailRow>($"""
            SELECT PublicId, Title, Summary, PublishedAtUtc, CoverImageId, EditedAtUtc, CommentsEnabled,
                   BodyMarkdown, CoverAlt, CoverCaption
            FROM content.v_PublicNews
            WHERE PublicId = {id} AND DATALENGTH(PublicId) = {id.Length * 2}
            """).SingleOrDefaultAsync();

        return row is null ? null : new News
        {
            Id = row.PublicId,
            Title = row.Title,
            Summary = row.Summary,
            PublishedAt = Utc(row.PublishedAtUtc),
            CoverImageId = row.CoverImageId,
            EditedAt = row.EditedAtUtc is { } edited ? Utc(edited) : null,
            CommentsEnabled = row.CommentsEnabled,
            BodyMarkdown = row.BodyMarkdown,
            CoverAlt = row.CoverAlt,
            CoverCaption = row.CoverCaption
        };
    }

    // GetUpdatesAsync — загружает страницу обновлений и определяет наличие следующей.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: UpdatesPage.
    public async Task<UpdatesPage> GetUpdatesAsync(int page, int pageSize)
    {
        var items = await database.Database.SqlQuery<UpdateCardRow>($"""
            SELECT PublicId, Title, Summary, PublishedAtUtc, CoverImageId, VersionLabel
            FROM content.v_PublicUpdate
            ORDER BY PublishedAtUtc DESC, PublicId
            OFFSET {Offset(page, pageSize)} ROWS FETCH NEXT {pageSize + 1} ROWS ONLY
            """).ToListAsync();

        return new UpdatesPage(items.Take(pageSize).Select(row => new Update
        {
            Id = row.PublicId,
            Title = row.Title,
            Summary = row.Summary,
            PublishedAt = Utc(row.PublishedAtUtc),
            CoverImageId = row.CoverImageId,
            Version = row.VersionLabel
        }).ToArray(), items.Count > pageSize && page < int.MaxValue ? page + 1 : null);
    }

    // GetUpdateByIdAsync — загружает опубликованный выпуск и его разделы.
    // Вход: id — ключ искомого объекта.
    // Результат: Update? или null при отсутствии данных.
    public async Task<Update?> GetUpdateByIdAsync(string id)
    {
        var row = await database.Database.SqlQuery<UpdateDetailRow>($"""
            SELECT PublicId, Title, Summary, PublishedAtUtc, CoverImageId, VersionLabel, EditedAtUtc,
                   CommentsEnabled, ReleaseDate, NewFeatures, Changes, Fixes, Balance
            FROM content.v_PublicUpdate
            WHERE PublicId = {id} AND DATALENGTH(PublicId) = {id.Length * 2}
            """).SingleOrDefaultAsync();

        return row is null ? null : new Update
        {
            Id = row.PublicId,
            Title = row.Title,
            Summary = row.Summary,
            PublishedAt = Utc(row.PublishedAtUtc),
            CoverImageId = row.CoverImageId,
            Version = row.VersionLabel,
            EditedAt = row.EditedAtUtc is { } edited ? Utc(edited) : null,
            CommentsEnabled = row.CommentsEnabled,
            ReleaseDate = row.ReleaseDate,
            Sections = new UpdateSections(row.NewFeatures, row.Changes, row.Fixes, row.Balance)
        };
    }

    // GetPublicImageKeyAsync — проверяет видимость изображения и получает его ключ хранения.
    // Вход: id — ключ искомого объекта.
    // Результат: string? или null при отсутствии данных.
    public Task<string?> GetPublicImageKeyAsync(string id) =>
        database.Database.SqlQuery<string>($"""
            SELECT StorageKey AS Value FROM media.v_PublicImage
            WHERE PublicId = {id} AND DATALENGTH(PublicId) = {id.Length * 2}
            """).SingleOrDefaultAsync();

    // Offset — вычисляет смещение SQL-выборки в 64-разрядной арифметике.
    // Вход: page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: long.
    private static long Offset(int page, int pageSize) => (page - 1L) * pageSize;

    // Utc — приводит дату публикации к UTC.
    // Вход: value — проверяемое значение.
    // Результат: DateTimeOffset.
    private static DateTimeOffset Utc(DateTime value) => new(value, TimeSpan.Zero);

    // Запись NewsCardRow — строка результата SQL (SqlPublicationStore).
    // Поля: PublicId, Title, Summary, PublishedAtUtc, CoverImageId.
    private sealed record NewsCardRow(string PublicId, string Title, string Summary, DateTime PublishedAtUtc, string? CoverImageId);
    // Запись NewsDetailRow — строка результата SQL (SqlPublicationStore).
    // Поля: PublicId, Title, Summary, PublishedAtUtc, CoverImageId, EditedAtUtc, CommentsEnabled, BodyMarkdown, CoverAlt, CoverCaption.
    private sealed record NewsDetailRow(string PublicId, string Title, string Summary, DateTime PublishedAtUtc,
        string? CoverImageId, DateTime? EditedAtUtc, bool CommentsEnabled, string BodyMarkdown, string? CoverAlt, string? CoverCaption);
    // Запись UpdateCardRow — строка результата SQL (SqlPublicationStore).
    // Поля: PublicId, Title, Summary, PublishedAtUtc, CoverImageId, VersionLabel.
    private sealed record UpdateCardRow(string PublicId, string Title, string Summary, DateTime PublishedAtUtc,
        string? CoverImageId, string VersionLabel);
    // Запись UpdateDetailRow — строка результата SQL (SqlPublicationStore).
    // Поля: PublicId, Title, Summary, PublishedAtUtc, CoverImageId, VersionLabel, EditedAtUtc, CommentsEnabled, ReleaseDate, NewFeatures, Changes, Fixes, Balance.
    private sealed record UpdateDetailRow(string PublicId, string Title, string Summary, DateTime PublishedAtUtc,
        string? CoverImageId, string VersionLabel, DateTime? EditedAtUtc, bool CommentsEnabled, DateOnly? ReleaseDate,
        string? NewFeatures, string? Changes, string? Fixes, string? Balance);
}
