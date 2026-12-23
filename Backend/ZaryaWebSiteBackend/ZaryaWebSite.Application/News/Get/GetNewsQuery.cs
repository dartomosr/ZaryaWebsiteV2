// Модуль GetNewsQuery.cs — операции раздела Get.
using MediatR;

namespace ZaryaWebSite.Application.News.Get;

// Запись GetNewsQuery — поля запроса (GetNewsQuery).
// Поля: Page, PageSize.
public record GetNewsQuery(int Page, int PageSize) : IRequest<IReadOnlyCollection<Domain.News>>;
