// Модуль PublicationCover.cs — операции раздела Controllers.
using MediatR;
using ZaryaWebSite.Application.Images.Get;

namespace ZaryaWebSite.WebApi.Controllers;

// Класс PublicationCover — представление данных публикацию обложку.
internal static class PublicationCover
{
    // FindImageIdAsync — проверяет наличие файла обложки перед выдачей ссылки.
    // Вход: sender — диспетчер прикладных запросов; coverImageId — ключ для поиска coverImage; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
    internal static async Task<string?> FindImageIdAsync(
        ISender sender, string? coverImageId, CancellationToken cancellationToken)
    {
        if (coverImageId is null)
        {
            return null;
        }

        var path = await sender.Send(new GetImageQuery(coverImageId), cancellationToken);
        return path is null ? null : coverImageId;
    }
}
