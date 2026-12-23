// Модуль GetUpdateByIdQuery.cs — операции раздела GetById.
using MediatR;

namespace ZaryaWebSite.Application.Updates.GetById;

// Запись GetUpdateByIdQuery — поля запроса (GetUpdateByIdQuery).
// Поля: Id.
public record GetUpdateByIdQuery(string Id) : IRequest<Domain.Update?>;
