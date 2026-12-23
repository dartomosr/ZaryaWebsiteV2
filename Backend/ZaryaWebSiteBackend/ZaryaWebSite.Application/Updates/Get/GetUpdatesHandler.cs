// Модуль GetUpdatesHandler.cs — выборка страницы выпусков игры.
using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.Updates.Get;

// Класс GetUpdatesHandler — выборка страницы выпусков игры.
// Зависимости: storageProvider — источник публикаций.
public class GetUpdatesHandler(IStorageProvider storageProvider) : IRequestHandler<GetUpdatesQuery, UpdatesPage>
{
    // Handle — загружает страницу обновлений и определяет наличие следующей.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: UpdatesPage.
    public Task<UpdatesPage> Handle(GetUpdatesQuery request, CancellationToken cancellationToken)
    {
        return storageProvider.GetUpdatesAsync(request.Page, request.PageSize);
    }
}
