// Модуль GetUpdateByIdHandler.cs — поиск описания конкретного выпуска.
using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.Updates.GetById;

// Класс GetUpdateByIdHandler — поиск описания конкретного выпуска.
// Зависимости: storageProvider — источник публикаций.
public class GetUpdateByIdHandler(IStorageProvider storageProvider) : IRequestHandler<GetUpdateByIdQuery, Domain.Update?>
{
    // Handle — читает версию игры вместе с разделами изменений.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: Domain.Update? или null при отсутствии данных.
    public Task<Domain.Update?> Handle(GetUpdateByIdQuery request, CancellationToken cancellationToken)
    {
        return storageProvider.GetUpdateByIdAsync(request.Id);
    }
}
