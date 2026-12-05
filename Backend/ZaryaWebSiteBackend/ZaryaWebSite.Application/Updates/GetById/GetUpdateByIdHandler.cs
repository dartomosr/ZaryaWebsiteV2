using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.Updates.GetById;

public class GetUpdateByIdHandler(IStorageProvider storageProvider) : IRequestHandler<GetUpdateByIdQuery, Domain.Update?>
{
    public Task<Domain.Update?> Handle(GetUpdateByIdQuery request, CancellationToken cancellationToken)
    {
        return storageProvider.GetUpdateByIdAsync(request.Id);
    }
}
