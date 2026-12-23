// Модуль UpdateResponseDto.cs — операции раздела Response.
namespace ZaryaWebSite.WebApi.DTO.Response;

// Запись UpdateResponseDto — данные для обмена (UpdateResponseDto).
// Поля: Id, Version, Title, Summary, CoverUrl, PublishedAt.
public record UpdateResponseDto(string Id, string Version, string Title, string Summary, string? CoverUrl, DateTime PublishedAt);

// Запись UpdatesPageResponseDto — данные для обмена (UpdateResponseDto).
// Поля: Items, Page, PageSize, NextPage.
public record UpdatesPageResponseDto(UpdateResponseDto[] Items, int Page, int PageSize, int? NextPage);

// Запись PublishedUpdateResponseDto — данные для обмена (UpdateResponseDto).
// Поля: Id, Version, Title, Summary, ReleaseDate, Sections, CoverUrl, PublishedAt, EditedAt, CommentsEnabled.
public record PublishedUpdateResponseDto(
    string Id,
    string Version,
    string Title,
    string Summary,
    DateOnly? ReleaseDate,
    IReadOnlyDictionary<string, string> Sections,
    string? CoverUrl,
    DateTime PublishedAt,
    DateTime? EditedAt,
    bool CommentsEnabled);
