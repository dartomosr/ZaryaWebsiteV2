using Microsoft.EntityFrameworkCore;
using ZaryaWebSite.Application.Interfaces;
using ZaryaWebSite.Application.Updates.Get;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.StorageProvider;

public sealed class PublicationDbContext(DbContextOptions<PublicationDbContext> options) : DbContext(options);

public sealed class SqlPublicationStore(PublicationDbContext database) : IStorageProvider
{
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

    public Task<string?> GetPublicImageKeyAsync(string id) =>
        database.Database.SqlQuery<string>($"""
            SELECT StorageKey AS Value FROM media.v_PublicImage
            WHERE PublicId = {id} AND DATALENGTH(PublicId) = {id.Length * 2}
            """).SingleOrDefaultAsync();

    private static long Offset(int page, int pageSize) => (page - 1L) * pageSize;

    private static DateTimeOffset Utc(DateTime value) => new(value, TimeSpan.Zero);

    private sealed record NewsCardRow(string PublicId, string Title, string Summary, DateTime PublishedAtUtc, string? CoverImageId);
    private sealed record NewsDetailRow(string PublicId, string Title, string Summary, DateTime PublishedAtUtc,
        string? CoverImageId, DateTime? EditedAtUtc, bool CommentsEnabled, string BodyMarkdown, string? CoverAlt, string? CoverCaption);
    private sealed record UpdateCardRow(string PublicId, string Title, string Summary, DateTime PublishedAtUtc,
        string? CoverImageId, string VersionLabel);
    private sealed record UpdateDetailRow(string PublicId, string Title, string Summary, DateTime PublishedAtUtc,
        string? CoverImageId, string VersionLabel, DateTime? EditedAtUtc, bool CommentsEnabled, DateOnly? ReleaseDate,
        string? NewFeatures, string? Changes, string? Fixes, string? Balance);
}
