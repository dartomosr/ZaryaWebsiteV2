using ZaryaWebSite.Application.Interfaces;
using ZaryaWebSite.StorageProvider;

namespace ZaryaWebSite.WebApi;

internal sealed class SqlImageProvider(SqlPublicationStore publications, ImageProvider.ImageProvider files) : IImageProvider
{
    public async Task<string?> GetImagePath(string id)
    {
        var key = await publications.GetPublicImageKeyAsync(id);
        return key is null ? null : files.GetStoredImagePath(key);
    }

    public Task SaveImage(int id, Stream image, string extension) =>
        throw new NotSupportedException("SQL media writes require a registered asset.");
}
