// Модуль NewsResponseDto.cs — операции раздела Response.
using System.Text.Json.Serialization;

namespace ZaryaWebSite.WebApi.DTO.Response;

// Запись NewsResponseDto — данные для обмена (NewsResponseDto).
// Поля: Id, Title, Summary, CoverUrl, PublishedAt.
public record NewsResponseDto(string Id, string Title, string Summary, string? CoverUrl, DateTime PublishedAt);

// Запись PublishedNewsResponseDto — данные для обмена (NewsResponseDto).
// Поля: Id, Title, Summary, BodyMarkdown, CoverUrl, PublishedAt, EditedAt, CommentsEnabled, CoverAlt, CoverCaption.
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
