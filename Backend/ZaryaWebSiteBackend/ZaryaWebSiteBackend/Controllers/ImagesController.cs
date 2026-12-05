using System.ComponentModel.DataAnnotations;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.StaticFiles;
using ZaryaWebSite.Application.Images.Get;

namespace ZaryaWebSite.WebApi.Controllers;

[ApiController, Route("api/images")]
public class ImagesController(ISender sender) : ControllerBase
{
    internal const string PublicImageRoute = "PublicImage";
    private static readonly FileExtensionContentTypeProvider ContentTypeProvider = new();

    [HttpGet("{id}", Name = PublicImageRoute)]
    public async Task<IActionResult> GetImage(
        [StringLength(128, MinimumLength = 1)] string id, CancellationToken cancellationToken)
    {
        var imagePath = await sender.Send(new GetImageQuery(id), cancellationToken);
        if (imagePath is null || !ContentTypeProvider.TryGetContentType(imagePath, out var contentType))
        {
            return NotFound();
        }

        return PhysicalFile(imagePath, contentType);
    }
}
