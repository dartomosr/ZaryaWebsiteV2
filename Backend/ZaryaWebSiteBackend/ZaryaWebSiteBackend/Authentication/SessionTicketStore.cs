// Модуль SessionTicketStore.cs — хранение билетов активных сеансов.
using System.Security.Cryptography;
using System.Collections.Concurrent;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Caching.Memory;

namespace ZaryaWebSite.WebApi.Authentication;

// Класс SessionTicketStore — хранение билетов активных сеансов.
// Зависимости: cache — хранилище временных значений.
internal sealed class SessionTicketStore(IMemoryCache cache) : ITicketStore
{
    private readonly ConcurrentDictionary<string, string> subjects = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, ConcurrentDictionary<string, byte>> keysBySubject = new(StringComparer.Ordinal);

    // StoreAsync — сохраняет билет сеанса.
    // Вход: ticket — Ticket.
    // Результат: string.
    public async Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await RenewAsync(key, ticket);
        return key;
    }

    // RenewAsync — продлевает действие билета сеанса.
    // Вход: key — ключ поиска; ticket — Ticket.
    // Результат: задача без возвращаемого значения.
    public Task RenewAsync(string key, AuthenticationTicket ticket)
    {
        cache.Set(key, ticket, ticket.Properties.ExpiresUtc ?? DateTimeOffset.UtcNow.AddMinutes(30));
        var subject = ticket.Principal.FindFirst("sub")?.Value;
        if (!string.IsNullOrWhiteSpace(subject))
        {
            if (subjects.TryGetValue(key, out var previous) && previous != subject && keysBySubject.TryGetValue(previous, out var oldKeys))
                oldKeys.TryRemove(key, out _);
            subjects[key] = subject;
            keysBySubject.GetOrAdd(subject, _ => new ConcurrentDictionary<string, byte>(StringComparer.Ordinal))[key] = 0;
        }
        return Task.CompletedTask;
    }

    // RetrieveAsync — читает сохранённый билет сеанса.
    // Вход: key — ключ поиска.
    // Результат: AuthenticationTicket? или null при отсутствии данных.
    public Task<AuthenticationTicket?> RetrieveAsync(string key)
    {
        var ticket = cache.Get<AuthenticationTicket>(key);
        if (ticket is null) RemoveIndexes(key);
        return Task.FromResult(ticket);
    }

    // RemoveAsync — удаляет выбранную запись.
    // Вход: key — ключ поиска.
    // Результат: задача без возвращаемого значения.
    public Task RemoveAsync(string key)
    {
        cache.Remove(key);
        RemoveIndexes(key);
        return Task.CompletedTask;
    }

    // RevokeUserSessions — завершает действующие сеансы аккаунта.
    // Вход: subject — идентификатор у поставщика входа.
    // Результат: значение не возвращается.
    public void RevokeUserSessions(string subject)
    {
        if (!keysBySubject.TryRemove(subject, out var keys)) return;
        foreach (var key in keys.Keys)
        {
            cache.Remove(key);
            subjects.TryRemove(key, out _);
        }
    }

    // RemoveIndexes — удаляет Indexes.
    // Вход: key — ключ поиска.
    // Результат: значение не возвращается.
    private void RemoveIndexes(string key)
    {
        if (!subjects.TryRemove(key, out var subject)) return;
        if (keysBySubject.TryGetValue(subject, out var keys))
        {
            keys.TryRemove(key, out _);
            if (keys.IsEmpty) keysBySubject.TryRemove(subject, out _);
        }
    }
}
