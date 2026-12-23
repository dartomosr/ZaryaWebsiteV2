// Модуль Update.cs — обновление игры.
namespace ZaryaWebSite.Domain;

// Класс Update — обновление игры.
public class Update
{
    public required string Id { get; set; }
    public required string Title { get; set; }
    public required string Summary { get; set; }
    public string? Version { get; set; }
    public DateOnly? ReleaseDate { get; set; }
    public UpdateSections? Sections { get; set; }
    public string? CoverImageId { get; set; }
    public DateTimeOffset? PublishedAt { get; set; }
    public DateTimeOffset? EditedAt { get; set; }
    public bool CommentsEnabled { get; set; }
    public bool IsPublished { get; set; } = true;
}

// Запись UpdateSections — данные для обмена (Update).
// Поля: NewFeatures, Changes, Fixes, Balance.
public record UpdateSections(string? NewFeatures, string? Changes, string? Fixes, string? Balance);
