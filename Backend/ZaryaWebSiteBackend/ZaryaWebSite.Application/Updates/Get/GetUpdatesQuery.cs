// Модуль GetUpdatesQuery.cs — операции раздела Get.
using MediatR;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.Application.Updates.Get;

// Запись GetUpdatesQuery — поля запроса (GetUpdatesQuery).
// Поля: Page, PageSize.
public record GetUpdatesQuery(int Page, int PageSize) : IRequest<UpdatesPage>;

// Запись UpdatesPage — данные для обмена (GetUpdatesQuery).
// Поля: Items, NextPage.
public record UpdatesPage(IReadOnlyCollection<Update> Items, int? NextPage);
