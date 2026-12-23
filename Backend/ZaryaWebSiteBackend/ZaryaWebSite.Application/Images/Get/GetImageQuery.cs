// Модуль GetImageQuery.cs — операции раздела Get.
using MediatR;

namespace ZaryaWebSite.Application.Images.Get;

// Запись GetImageQuery — поля запроса (GetImageQuery).
// Поля: Id.
public record GetImageQuery(string Id) : IRequest<string?>;
