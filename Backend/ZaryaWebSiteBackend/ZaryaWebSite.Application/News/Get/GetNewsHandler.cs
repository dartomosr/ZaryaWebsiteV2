using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.News.Get;

public class GetNewsHandler(IStorageProvider storageProvider) : IRequestHandler<GetNewsQuery, IReadOnlyCollection<Domain.News>>
{
    public Task<IReadOnlyCollection<Domain.News>> Handle(GetNewsQuery request, CancellationToken cancellationToken)
    {
        return storageProvider.GetNewsAsync(request.Page, request.PageSize);
    }
}
