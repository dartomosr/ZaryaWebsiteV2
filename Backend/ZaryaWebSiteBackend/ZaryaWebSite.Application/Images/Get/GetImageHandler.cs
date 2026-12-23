// Модуль GetImageHandler.cs — получение пути к запрошенному изображению.
using MediatR;
using ZaryaWebSite.Application.Interfaces;

namespace ZaryaWebSite.Application.Images.Get;

// Класс GetImageHandler — получение пути к запрошенному изображению.
// Зависимости: imageProvider — служба поиска файлов.
public class GetImageHandler(IImageProvider imageProvider) : IRequestHandler<GetImageQuery, string?>
{
    // Handle — находит доступное изображение по ключу.
    // Вход: request — данные обрабатываемого запроса; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
    public Task<string?> Handle(GetImageQuery request, CancellationToken cancellationToken)
    {
        return imageProvider.GetImagePath(request.Id);
    }
}
