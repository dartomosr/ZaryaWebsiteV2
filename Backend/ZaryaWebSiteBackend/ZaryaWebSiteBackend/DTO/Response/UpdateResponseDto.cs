namespace ZaryaWebSite.WebApi.DTO.Response;

public record UpdateResponseDto(string Id, string Version, string Title, string Summary, string? CoverUrl, DateTime PublishedAt);

public record UpdatesPageResponseDto(UpdateResponseDto[] Items, int Page, int PageSize, int? NextPage);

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
