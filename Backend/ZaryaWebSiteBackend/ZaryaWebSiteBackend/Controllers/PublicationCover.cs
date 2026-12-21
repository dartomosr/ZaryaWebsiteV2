using MediatR;
using ZaryaWebSite.Application.Images.Get;

namespace ZaryaWebSite.WebApi.Controllers;

internal static class PublicationCover
{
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
