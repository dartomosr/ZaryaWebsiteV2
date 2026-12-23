// Модуль GetNewsByIdQuery.cs — операции раздела GetById.
using MediatR;

namespace ZaryaWebSite.Application.News.GetById;

// Запись GetNewsByIdQuery — поля запроса (GetNewsByIdQuery).
// Поля: Id.
public record GetNewsByIdQuery(string Id) : IRequest<Domain.News?>;
