using MediatR;

namespace ZaryaWebSite.Application.Updates.GetById;

public record GetUpdateByIdQuery(string Id) : IRequest<Domain.Update?>;
