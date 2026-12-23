// Модуль NewsController.cs — новости.
using System.ComponentModel.DataAnnotations;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using ZaryaWebSite.Application.News.Get;
using ZaryaWebSite.Application.News.GetById;
using ZaryaWebSite.WebApi.DTO.Response;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс NewsController — новости.
// Зависимости: sender — диспетчер прикладных запросов.
[ApiController, Route("api/news")]
public class NewsController(ISender sender) : ControllerBase
{
    // GetNews — возвращает страницу видимых новостей в порядке публикации.
    // Вход: cancellationToken — отмена запроса вызывающей стороной; page — номер страницы от единицы; pageSize — максимум записей на странице.
    // Результат: ActionResult<NewsResponseDto[]>.
    [HttpGet]
    public async Task<ActionResult<NewsResponseDto[]>> GetNews(
        CancellationToken cancellationToken,
        [Range(1, int.MaxValue)] int page = 1,
        [Range(1, 50)] int pageSize = 12)
    {
        var news = await sender.Send(new GetNewsQuery(page, pageSize), cancellationToken);
        var responses = new List<NewsResponseDto>(news.Count);
        foreach (var item in news)
        {
            var imageId = await PublicationCover.FindImageIdAsync(sender, item.CoverImageId, cancellationToken);
            var coverUrl = imageId is null ? null : Url.RouteUrl(ImagesController.PublicImageRoute, new { id = imageId });
            responses.Add(new NewsResponseDto(item.Id, item.Title, item.Summary, coverUrl, item.PublishedAt!.Value.UtcDateTime));
        }

        return Ok(responses.ToArray());
    }

    // GetNewsById — ищет публичную новость по идентификатору.
    // Вход: newsId — ключ новости; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: ActionResult<PublishedNewsResponseDto>.
    [HttpGet("{newsId}")]
    public async Task<ActionResult<PublishedNewsResponseDto>> GetNewsById(
        [StringLength(128, MinimumLength = 1)] string newsId, CancellationToken cancellationToken)
    {
        var news = await sender.Send(new GetNewsByIdQuery(newsId), cancellationToken);
        if (news is null)
        {
            return NotFound();
        }

        var imageId = await PublicationCover.FindImageIdAsync(sender, news.CoverImageId, cancellationToken);
        var coverUrl = imageId is null ? null : Url.Link(ImagesController.PublicImageRoute, new { id = imageId });
        return Ok(new PublishedNewsResponseDto(
            news.Id,
            news.Title,
            news.Summary,
            string.IsNullOrWhiteSpace(news.BodyMarkdown) ? news.Summary : news.BodyMarkdown,
            coverUrl,
            news.PublishedAt!.Value.UtcDateTime,
            news.EditedAt?.UtcDateTime,
            news.CommentsEnabled,
            coverUrl is null || string.IsNullOrWhiteSpace(news.CoverAlt) ? null : news.CoverAlt,
            coverUrl is null || string.IsNullOrWhiteSpace(news.CoverCaption) ? null : news.CoverCaption));
    }
}
