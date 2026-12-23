// Модуль GetNewsByIdHandler.cs — поиск одной статьи в выбранном хранилище.
using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.News.GetById;

// Класс GetNewsByIdHandler — поиск одной статьи в выбранном хранилище.
// Зависимости: storageProvider — источник публикаций.
public class GetNewsByIdHandler(IStorageProvider storageProvider) : IRequestHandler<GetNewsByIdQuery, Domain.News?>
{
    // Handle — ищет опубликованную новость по публичному ключу.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: Domain.News? или null при отсутствии данных.
    public Task<Domain.News?> Handle(GetNewsByIdQuery request, CancellationToken cancellationToken)
    {
        return storageProvider.GetNewsByIdAsync(request.Id);
    }
}
