using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.Updates.Get;

public class GetUpdatesHandler(IStorageProvider storageProvider) : IRequestHandler<GetUpdatesQuery, UpdatesPage>
{
    public Task<UpdatesPage> Handle(GetUpdatesQuery request, CancellationToken cancellationToken)
    {
        return storageProvider.GetUpdatesAsync(request.Page, request.PageSize);
    }
}
