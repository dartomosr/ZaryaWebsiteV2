using System.Security.Cryptography;
using System.Collections.Concurrent;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Caching.Memory;

namespace ZaryaWebSite.WebApi.Authentication;

internal sealed class SessionTicketStore(IMemoryCache cache) : ITicketStore
{
    private readonly ConcurrentDictionary<string, string> subjects = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, ConcurrentDictionary<string, byte>> keysBySubject = new(StringComparer.Ordinal);

    public async Task<string> StoreAsync(AuthenticationTicket ticket)
    {
        var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        await RenewAsync(key, ticket);
        return key;
    }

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

    public Task<AuthenticationTicket?> RetrieveAsync(string key)
    {
        var ticket = cache.Get<AuthenticationTicket>(key);
        if (ticket is null) RemoveIndexes(key);
        return Task.FromResult(ticket);
    }

    public Task RemoveAsync(string key)
    {
        cache.Remove(key);
        RemoveIndexes(key);
        return Task.CompletedTask;
    }

    public void RevokeUserSessions(string subject)
    {
        if (!keysBySubject.TryRemove(subject, out var keys)) return;
        foreach (var key in keys.Keys)
        {
            cache.Remove(key);
            subjects.TryRemove(key, out _);
        }
    }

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
