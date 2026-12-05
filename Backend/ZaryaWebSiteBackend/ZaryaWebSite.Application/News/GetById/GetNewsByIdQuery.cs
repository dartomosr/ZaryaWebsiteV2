using MediatR;

namespace ZaryaWebSite.Application.News.GetById;

public record GetNewsByIdQuery(string Id) : IRequest<Domain.News?>;
