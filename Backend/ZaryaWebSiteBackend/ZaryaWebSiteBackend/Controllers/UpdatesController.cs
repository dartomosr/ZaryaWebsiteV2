// Модуль UpdatesController.cs — обновления игры.
using System.ComponentModel.DataAnnotations;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using ZaryaWebSite.Application.Updates.Get;
using ZaryaWebSite.Application.Updates.GetById;
using ZaryaWebSite.Domain;
using ZaryaWebSite.WebApi.DTO.Response;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс UpdatesController — обновления игры.
// Зависимости: sender — диспетчер прикладных запросов.
[ApiController, Route("api/updates")]
public class UpdatesController(ISender sender) : ControllerBase
{
    // GetUpdates — загружает страницу обновлений и определяет наличие следующей.
    // Вход: cancellationToken — отмена запроса вызывающей стороной; page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: ActionResult<UpdatesPageResponseDto>.
    [HttpGet]
    public async Task<ActionResult<UpdatesPageResponseDto>> GetUpdates(
        CancellationToken cancellationToken,
        [Range(1, int.MaxValue)] int page = 1,
        [Range(1, 50)] int pageSize = 12)
    {
        var updates = await sender.Send(new GetUpdatesQuery(page, pageSize), cancellationToken);
        var responses = new List<UpdateResponseDto>(updates.Items.Count);
        foreach (var update in updates.Items)
        {
            var coverUrl = await GetCoverUrlAsync(update, cancellationToken);
            responses.Add(new UpdateResponseDto(
                update.Id, GetVersion(update), update.Title, update.Summary, coverUrl, update.PublishedAt!.Value.UtcDateTime));
        }

        return Ok(new UpdatesPageResponseDto(responses.ToArray(), page, pageSize, updates.NextPage));
    }

    // GetUpdateById — загружает опубликованный выпуск и его разделы.
    // Вход: updateId — ключ выпуска; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: ActionResult<PublishedUpdateResponseDto>.
    [HttpGet("{updateId}")]
    public async Task<ActionResult<PublishedUpdateResponseDto>> GetUpdateById(
        [StringLength(128, MinimumLength = 1)] string updateId, CancellationToken cancellationToken)
    {
        var update = await sender.Send(new GetUpdateByIdQuery(updateId), cancellationToken);
        if (update is null)
        {
            return NotFound();
        }

        var coverUrl = await GetCoverUrlAsync(update, cancellationToken);
        return Ok(new PublishedUpdateResponseDto(
            update.Id,
            GetVersion(update),
            update.Title,
            update.Summary,
            update.ReleaseDate,
            GetSections(update),
            coverUrl,
            update.PublishedAt!.Value.UtcDateTime,
            update.EditedAt?.UtcDateTime,
            update.CommentsEnabled));
    }

    // GetCoverUrlAsync — получает ссылку на обложку.
    // Вход: update — версию игры; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
    private async Task<string?> GetCoverUrlAsync(Update update, CancellationToken cancellationToken)
    {
        var imageId = await PublicationCover.FindImageIdAsync(sender, update.CoverImageId, cancellationToken);
        return imageId is null ? null : Url.Link(ImagesController.PublicImageRoute, new { id = imageId });
    }

    // GetVersion — получает версию записи.
    // Вход: update — версию игры.
    // Результат: string.
    private static string GetVersion(Update update)
    {
        return string.IsNullOrWhiteSpace(update.Version) ? "Version unspecified" : update.Version;
    }

    // GetSections — получает разделы обновления.
    // Вход: update — версию игры.
    // Результат: IReadOnlyDictionary<string, string>.
    private static IReadOnlyDictionary<string, string> GetSections(Update update)
    {
        var sections = new Dictionary<string, string>();
        if (update.Sections is { } content)
        {
            AddSection("newFeatures", content.NewFeatures);
            AddSection("changes", content.Changes);
            AddSection("fixes", content.Fixes);
            AddSection("balance", content.Balance);
        }

        if (sections.Count == 0)
        {
            sections.Add("changes", update.Summary);
        }

        return sections;

        // AddSection — добавляет заполненный раздел описания выпуска.
        // Вход: name — имя поля или ресурса; markdown — Markdown.
        // Результат: значение не возвращается.
        void AddSection(string name, string? markdown)
        {
            if (!string.IsNullOrWhiteSpace(markdown))
            {
                sections.Add(name, markdown);
            }
        }
    }
}
