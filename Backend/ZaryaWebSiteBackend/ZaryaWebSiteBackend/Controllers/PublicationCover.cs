using System.Globalization;
using MediatR;
using ZaryaWebSite.Application.Images.Get;

namespace ZaryaWebSite.WebApi.Controllers;

internal static class PublicationCover
{
    internal const string DefaultImageId = "news-default";

    internal static async Task<string?> FindImageIdAsync(
        ISender sender, string? coverImageId, string publicationId, CancellationToken cancellationToken)
    {
        if (coverImageId is null && int.TryParse(publicationId, CultureInfo.InvariantCulture, out _))
        {
            coverImageId = publicationId;
        }

        if (coverImageId is null)
        {
            return null;
        }

        var path = await sender.Send(new GetImageQuery(coverImageId), cancellationToken);
        return path is null ? null : coverImageId;
    }
}
