using System.ComponentModel.DataAnnotations;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using ZaryaWebSite.Application.News.Get;
using ZaryaWebSite.Application.News.GetById;
using ZaryaWebSite.WebApi.DTO.Response;

namespace ZaryaWebSite.WebApi.Controllers;

[ApiController, Route("api/news")]
public class NewsController(ISender sender) : ControllerBase
{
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
            var imageId = await PublicationCover.FindImageIdAsync(sender, item.CoverImageId, item.Id, cancellationToken)
                ?? PublicationCover.DefaultImageId;
            var coverUrl = Url.RouteUrl(ImagesController.PublicImageRoute, new { id = imageId })!;
            responses.Add(new NewsResponseDto(item.Id, item.Title, item.Summary, coverUrl, item.PublishedAt!.Value.UtcDateTime));
        }

        return Ok(responses.ToArray());
    }

    [HttpGet("{newsId}")]
    public async Task<ActionResult<PublishedNewsResponseDto>> GetNewsById(
        [StringLength(128, MinimumLength = 1)] string newsId, CancellationToken cancellationToken)
    {
        var news = await sender.Send(new GetNewsByIdQuery(newsId), cancellationToken);
        if (news is null)
        {
            return NotFound();
        }

        var imageId = await PublicationCover.FindImageIdAsync(sender, news.CoverImageId, news.Id, cancellationToken);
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
