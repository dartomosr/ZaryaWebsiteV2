// Модуль GetNewsHandler.cs — передача параметров ленты поставщику публикаций.
using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.News.Get;

// Класс GetNewsHandler — передача параметров ленты поставщику публикаций.
// Зависимости: storageProvider — источник публикаций.
public class GetNewsHandler(IStorageProvider storageProvider) : IRequestHandler<GetNewsQuery, IReadOnlyCollection<Domain.News>>
{
    // Handle — возвращает страницу видимых новостей в порядке публикации.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: IReadOnlyCollection<Domain.News>.
    public Task<IReadOnlyCollection<Domain.News>> Handle(GetNewsQuery request, CancellationToken cancellationToken)
    {
        return storageProvider.GetNewsAsync(request.Page, request.PageSize);
    }
}
