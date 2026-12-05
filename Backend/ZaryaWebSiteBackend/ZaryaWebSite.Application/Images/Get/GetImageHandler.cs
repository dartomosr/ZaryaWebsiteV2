using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.Images.Get;

public class GetImageHandler(IImageProvider imageProvider) : IRequestHandler<GetImageQuery, string?>
{
    public Task<string?> Handle(GetImageQuery request, CancellationToken cancellationToken)
    {
        return imageProvider.GetImagePath(request.Id);
    }
}
