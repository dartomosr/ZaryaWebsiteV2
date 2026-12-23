// Модуль ImagesController.cs — публичная выдача изображений.
using System.ComponentModel.DataAnnotations;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.StaticFiles;
using ZaryaWebSite.Application.Images.Get;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс ImagesController — публичная выдача изображений.
// Зависимости: sender — диспетчер прикладных запросов.
[ApiController, Route("api/images")]
public class ImagesController(ISender sender) : ControllerBase
{
    internal const string PublicImageRoute = "PublicImage";
    private static readonly FileExtensionContentTypeProvider ContentTypeProvider = new();

    // GetImage — находит доступное изображение по ключу.
    // Вход: id — ключ искомого объекта; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: HTTP-ответ с кодом операции и данными либо описанием ошибки.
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
