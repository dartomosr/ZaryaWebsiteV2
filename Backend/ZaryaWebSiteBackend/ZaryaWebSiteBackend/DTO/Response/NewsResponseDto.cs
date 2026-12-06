using System.Text.Json.Serialization;

namespace ZaryaWebSite.WebApi.DTO.Response;

public record NewsResponseDto(string Id, string Title, string Summary, string? CoverUrl, DateTime PublishedAt);

public record PublishedNewsResponseDto(
    string Id,
    string Title,
    string Summary,
    string BodyMarkdown,
    string? CoverUrl,
    DateTime PublishedAt,
    DateTime? EditedAt,
    bool CommentsEnabled,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? CoverAlt,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? CoverCaption);
