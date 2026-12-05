using MediatR;

namespace ZaryaWebSite.Application.Images.Get;

public record GetImageQuery(string Id) : IRequest<string?>;
