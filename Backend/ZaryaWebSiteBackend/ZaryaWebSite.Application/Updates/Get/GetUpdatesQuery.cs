using MediatR;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.Application.Updates.Get;

public record GetUpdatesQuery(int Page, int PageSize) : IRequest<UpdatesPage>;

public record UpdatesPage(IReadOnlyCollection<Update> Items, int? NextPage);
