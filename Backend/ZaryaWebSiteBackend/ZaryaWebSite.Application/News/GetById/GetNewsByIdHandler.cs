using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.News.GetById;

public class GetNewsByIdHandler(IStorageProvider storageProvider) : IRequestHandler<GetNewsByIdQuery, Domain.News?>
{
    public Task<Domain.News?> Handle(GetNewsByIdQuery request, CancellationToken cancellationToken)
    {
        return storageProvider.GetNewsByIdAsync(request.Id);
    }
}
