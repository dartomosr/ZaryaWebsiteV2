using ZaryaWebSite.Application.Updates.Get;
using ZaryaWebSite.Domain;

namespace ZaryaWebSite.Application.Interfaces;

public interface IStorageProvider
{
    Task<IReadOnlyCollection<Domain.News>> GetNewsAsync(int page, int pageSize);
    Task<Domain.News?> GetNewsByIdAsync(string id);
    Task<UpdatesPage> GetUpdatesAsync(int page, int pageSize);
    Task<Update?> GetUpdateByIdAsync(string id);
}
