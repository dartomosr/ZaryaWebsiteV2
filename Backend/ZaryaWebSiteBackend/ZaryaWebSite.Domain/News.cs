// Модуль News.cs — новости.
namespace ZaryaWebSite.Domain;

// Класс News — новости.
public class News
{
    public required string Id { get; set; }
    public required string Title { get; set; }
    public required string Summary { get; set; }
    public string? BodyMarkdown { get; set; }
    public string? CoverImageId { get; set; }
    public string? CoverAlt { get; set; }
    public string? CoverCaption { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
    public DateTimeOffset? EditedAt { get; set; }
    public bool CommentsEnabled { get; set; }
    public bool IsPublished { get; set; } = true;
}
