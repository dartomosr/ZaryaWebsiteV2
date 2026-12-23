// Модуль AccountOperationStore.cs — хранение и погашение одноразовых подтверждений аккаунта.
using System.Net;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using ZaryaWebSite.StorageProvider;

namespace ZaryaWebSite.WebApi.Authentication;

// Класс AccountOperationStore — хранение и погашение одноразовых подтверждений аккаунта.
// Зависимости: database — подключение к данным; configuration — настройки приложения.
public sealed class AccountOperationStore(PublicationDbContext database, IConfiguration configuration)
{
    // CreateTokenAsync — создаёт токен подтверждения.
    // Вход: userId — ключ пользователя; kind — разновидность объекта; recipient — Recipient; cancellationToken — отмена запроса вызывающей стороной; requestedEmail — Requested почтовый адрес; requestedBy — Requested By; lifetimeMinutes — Lifetime Minutes.
    // Результат: string.
    public async Task<string> CreateTokenAsync(long userId, string kind, string recipient, CancellationToken cancellationToken,
        string? requestedEmail = null, long? requestedBy = null, int lifetimeMinutes = 30)
    {
        var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        var operationId = Guid.NewGuid();
        var expires = DateTime.UtcNow.AddMinutes(lifetimeMinutes);
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE operationRow SET [State] = 'cancelled'
            FROM [account].AccountOperation AS operationRow
            WHERE TargetUserId = {userId} AND Kind = {kind} AND [State] = 'pending';
            UPDATE proof SET RevokedAtUtc = SYSUTCDATETIME()
            FROM [account].OperationProof AS proof
            INNER JOIN [account].AccountOperation AS operationRow ON operationRow.OperationId = proof.OperationId
            WHERE operationRow.TargetUserId = {userId} AND operationRow.Kind = {kind}
              AND proof.UsedAtUtc IS NULL AND proof.RevokedAtUtc IS NULL;
            """, cancellationToken);
        if (kind == "email-change")
            await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [account].PendingEmailChange WHERE UserId = {userId};", cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT [account].AccountOperation (OperationId, TargetUserId, RequestedByUserId, Kind, State, ExpiresAtUtc)
            VALUES ({operationId}, {userId}, {requestedBy}, {kind}, 'pending', {expires});
            INSERT [account].OperationProof (OperationId, Kind, TokenDigest, ExpiresAtUtc)
            VALUES ({operationId}, {kind}, {digest}, {expires});
            """, cancellationToken);
        if (kind == "email-change" && requestedEmail is not null)
        {
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                DELETE FROM [account].PendingEmailChange WHERE UserId = {userId};
                INSERT [account].PendingEmailChange (UserId, OperationId, RequestedEmail) VALUES ({userId}, {operationId}, {requestedEmail});
                """, cancellationToken);
        }
        await tx.CommitAsync(cancellationToken);
        await SendAsync(recipient, kind, token, cancellationToken);
        return token;
    }

    // ConsumeAsync — погашает одноразовое подтверждение после проверки.
    // Вход: token — маркер подтверждения; expectedKind — ожидаемый тип объекта; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: (long UserId, string Kind, string? RequestedEmail) или null при отсутствии данных.
    public async Task<(long UserId, string Kind, string? RequestedEmail)> ConsumeAsync(string token, string? expectedKind,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(token)) throw new FeatureStoreException(400, "token_required");
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        var record = await FindAsync(digest, expectedKind, cancellationToken);
        if (record is null || record.TargetUserId is null)
            throw new FeatureStoreException(410, "token_invalid_or_expired");
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE [account].OperationProof SET UsedAtUtc = SYSUTCDATETIME() WHERE OperationId = {record.OperationId} AND UsedAtUtc IS NULL;
            UPDATE [account].AccountOperation SET [State] = 'completed', CompletedAtUtc = SYSUTCDATETIME()
                WHERE OperationId = {record.OperationId} AND [State] = 'pending';
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return (record.TargetUserId.Value, record.Kind, record.RequestedEmail);
    }

    // InspectAsync — проверяет метаданные и содержимое файла перед импортом.
    // Вход: token — маркер подтверждения; expectedKind — ожидаемый тип объекта; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: (long UserId, string Kind, string? RequestedEmail) или null при отсутствии данных.
    public async Task<(long UserId, string Kind, string? RequestedEmail)> InspectAsync(string token, string expectedKind,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(token)) throw new FeatureStoreException(400, "token_required");
        var record = await FindAsync(SHA256.HashData(Encoding.UTF8.GetBytes(token)), expectedKind, cancellationToken);
        if (record is null || record.TargetUserId is null) throw new FeatureStoreException(410, "token_invalid_or_expired");
        return (record.TargetUserId.Value, record.Kind, record.RequestedEmail);
    }

    // FindAsync — ищет действующую операцию по подтверждению.
    // Вход: digest — Digest; expectedKind — ожидаемый тип объекта; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: OperationRow? или null при отсутствии данных.
    private Task<OperationRow?> FindAsync(byte[] digest, string? expectedKind, CancellationToken cancellationToken) =>
        database.Database.SqlQuery<OperationRow>($"""
            SELECT operation.TargetUserId, operation.OperationId, operation.Kind, pending.RequestedEmail
            FROM [account].OperationProof AS proof WITH (UPDLOCK, HOLDLOCK)
            INNER JOIN [account].AccountOperation AS operation ON operation.OperationId = proof.OperationId
            LEFT JOIN [account].PendingEmailChange AS pending ON pending.OperationId = operation.OperationId
            WHERE proof.TokenDigest = {digest} AND proof.UsedAtUtc IS NULL AND proof.RevokedAtUtc IS NULL
              AND proof.ExpiresAtUtc > SYSUTCDATETIME() AND operation.[State] = 'pending'
              AND operation.ExpiresAtUtc > SYSUTCDATETIME() AND ({expectedKind} IS NULL OR operation.Kind = {expectedKind})
            """).SingleOrDefaultAsync(cancellationToken);

    // GetPendingEmailAsync — получает адрес, ожидающий подтверждения.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
    public Task<string?> GetPendingEmailAsync(long userId, CancellationToken cancellationToken) =>
        database.Database.SqlQuery<string?>($"SELECT RequestedEmail AS Value FROM [account].PendingEmailChange WHERE UserId = {userId}")
            .SingleOrDefaultAsync(cancellationToken);

    // GetSubjectAsync — определяет внешний идентификатор пользователя.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
    public Task<string?> GetSubjectAsync(long userId, CancellationToken cancellationToken) =>
        database.Database.SqlQuery<string?>($"SELECT Subject AS Value FROM [account].UserAccount WHERE UserId = {userId} AND [Status] = 'active'")
            .SingleOrDefaultAsync(cancellationToken);

    // GetUserIdAsync — определяет внутренний ключ текущего пользователя.
    // Вход: issuer — поставщик удостоверения; subject — идентификатор у поставщика входа; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
    public async Task<long> GetUserIdAsync(string issuer, string subject, CancellationToken cancellationToken)
    {
        var id = await database.Database.SqlQuery<long>($"""
            SELECT accountRow.UserId AS Value FROM [account].UserAccount accountRow
            INNER JOIN [account].IdentityProvider provider ON provider.ProviderId = accountRow.ProviderId
            WHERE provider.Issuer = {issuer} AND accountRow.Subject = {subject} AND accountRow.[Status] = 'active'
            """).SingleOrDefaultAsync(cancellationToken);
        return id == 0 ? throw new FeatureStoreException(404, "account_not_found") : id;
    }

    // GetRoleAsync — определяет роль по учётной записи.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string? или null при отсутствии данных.
    public Task<string?> GetRoleAsync(long userId, CancellationToken cancellationToken) =>
        database.Database.SqlQuery<string?>($"SELECT RoleCode AS Value FROM [account].UserAccount WHERE UserId = {userId} AND [Status] = 'active'")
            .SingleOrDefaultAsync(cancellationToken);

    // ClearPendingEmailAsync — очищает адрес, ожидающий подтверждения.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public Task ClearPendingEmailAsync(long userId, CancellationToken cancellationToken) =>
        database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [account].PendingEmailChange WHERE UserId = {userId};", cancellationToken);

    // DeleteAccountAsync — удаляет учётную запись.
    // Вход: userId — ключ пользователя; commentAction — комментарий команду; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task DeleteAccountAsync(long userId, string commentAction, CancellationToken cancellationToken)
    {
        var role = await GetRoleAsync(userId, cancellationToken);
        if (role is null) throw new FeatureStoreException(404, "account_not_found");
        if (role == "owner") throw new FeatureStoreException(409, "owner_account_cannot_be_deleted");
        if (commentAction is not ("keep_anonymized" or "erase_text")) throw new FeatureStoreException(400, "invalid_comment_action");
        var operationId = Guid.NewGuid();
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT [account].AccountOperation (OperationId, TargetUserId, Kind, State, CompletedAtUtc)
                VALUES ({operationId}, {userId}, 'account-delete', 'completed', SYSUTCDATETIME());
            INSERT [account].AccountDeletion (OperationId, CommentAction) VALUES ({operationId}, {commentAction});
            UPDATE social.Comment SET AuthorId = NULL, Body = CASE WHEN {commentAction} = 'erase_text' THEN NULL ELSE Body END,
                RemovedAtUtc = CASE WHEN {commentAction} = 'erase_text' THEN COALESCE(RemovedAtUtc, SYSUTCDATETIME()) ELSE RemovedAtUtc END
                WHERE AuthorId = {userId};
            UPDATE [account].UserProfile SET AvatarMediaId = NULL, UpdatedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId};
            DELETE FROM [account].RecoveryCode WHERE UserId = {userId};
            UPDATE [account].SecondFactor SET SecretCipher = NULL, PendingSecretCipher = NULL, PendingExpiresAtUtc = NULL,
                PendingSessionDigest = NULL, EnabledAtUtc = NULL, LastCounter = NULL, UpdatedAtUtc = SYSUTCDATETIME()
                WHERE UserId = {userId};
            UPDATE [account].OwnerEmergencyKey SET RevokedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId} AND RevokedAtUtc IS NULL;
            UPDATE [account].UserAccount SET [Status] = 'deleted', DeletedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId} AND [Status] = 'active';
            UPDATE [account].WebSession SET RevokedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId} AND RevokedAtUtc IS NULL;
            """, cancellationToken);
        await RevokeUserOperationsAsync(userId, cancellationToken);
        await tx.CommitAsync(cancellationToken);
    }

    // TransferOwnershipAsync — передаёт права владельца выбранной учётной записи.
    // Вход: ownerUserId — ключ для поиска ownerUser; targetUserId — ключ для поиска targetUser; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task TransferOwnershipAsync(long ownerUserId, long targetUserId, CancellationToken cancellationToken)
    {
        if (ownerUserId == targetUserId) throw new FeatureStoreException(409, "cannot_transfer_ownership_to_self");
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        var eligible = await database.Database.SqlQuery<long>($"""
            SELECT COUNT_BIG(*) AS Value FROM [account].UserAccount WITH (UPDLOCK, HOLDLOCK)
            WHERE UserId IN ({ownerUserId}, {targetUserId}) AND [Status] = 'active'
            """).SingleAsync(cancellationToken);
        if (eligible != 2) throw new FeatureStoreException(404, "account_not_found");
        var owners = await database.Database.SqlQuery<long>($"SELECT COUNT_BIG(*) AS Value FROM [account].UserAccount WITH (UPDLOCK, HOLDLOCK) WHERE RoleCode = 'owner' AND [Status] = 'active'")
            .SingleAsync(cancellationToken);
        if (owners != 1) throw new FeatureStoreException(409, "owner_invariant_failed");
        var sourceRole = await GetRoleAsync(ownerUserId, cancellationToken);
        if (sourceRole != "owner") throw new FeatureStoreException(403, "owner_required");
        var operationId = Guid.NewGuid();
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT [account].AccountOperation (OperationId, TargetUserId, RequestedByUserId, VerifiedByUserId, Kind, State, VerifiedAtUtc, CompletedAtUtc)
                VALUES ({operationId}, {targetUserId}, {ownerUserId}, {ownerUserId}, 'owner-transfer', 'completed', SYSUTCDATETIME(), SYSUTCDATETIME());
            UPDATE [account].UserAccount SET RoleCode = 'user' WHERE UserId = {ownerUserId} AND RoleCode = 'owner';
            UPDATE [account].UserAccount SET RoleCode = 'owner' WHERE UserId = {targetUserId} AND [Status] = 'active';
            UPDATE [account].OwnerEmergencyKey SET RevokedAtUtc = SYSUTCDATETIME() WHERE UserId = {ownerUserId} AND RevokedAtUtc IS NULL;
            UPDATE [account].OwnerEmergencyKey SET RevokedAtUtc = SYSUTCDATETIME() WHERE UserId = {targetUserId} AND RevokedAtUtc IS NULL;
            UPDATE oldOps SET [State] = 'cancelled'
            FROM [account].AccountOperation oldOps WHERE TargetUserId = {ownerUserId} AND [State] IN ('pending','verified');
            UPDATE proof SET RevokedAtUtc = SYSUTCDATETIME()
            FROM [account].OperationProof AS proof INNER JOIN [account].AccountOperation AS op ON op.OperationId = proof.OperationId
            WHERE op.TargetUserId = {ownerUserId} AND proof.UsedAtUtc IS NULL AND proof.RevokedAtUtc IS NULL;
            DELETE FROM [account].PendingEmailChange WHERE UserId = {ownerUserId};
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
    }

    // CancelPendingEmailAsync — отменяет адрес, ожидающий подтверждения.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task CancelPendingEmailAsync(long userId, CancellationToken cancellationToken)
    {
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE operationRow SET [State] = 'cancelled'
            FROM [account].AccountOperation AS operationRow
            INNER JOIN [account].PendingEmailChange AS pending ON pending.OperationId = operationRow.OperationId
            WHERE pending.UserId = {userId} AND operationRow.[State] = 'pending';
            UPDATE proof SET RevokedAtUtc = SYSUTCDATETIME()
            FROM [account].OperationProof AS proof
            INNER JOIN [account].PendingEmailChange AS pending ON pending.OperationId = proof.OperationId
            WHERE pending.UserId = {userId} AND proof.UsedAtUtc IS NULL AND proof.RevokedAtUtc IS NULL;
            DELETE FROM [account].PendingEmailChange WHERE UserId = {userId};
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
    }

    // RevokeUserOperationsAsync — отменяет незавершённые операции пользователя.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task RevokeUserOperationsAsync(long userId, CancellationToken cancellationToken)
    {
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE operationRow SET [State] = 'cancelled'
            FROM [account].AccountOperation AS operationRow WHERE TargetUserId = {userId} AND [State] IN ('pending','verified');
            UPDATE proof SET RevokedAtUtc = SYSUTCDATETIME()
            FROM [account].OperationProof AS proof INNER JOIN [account].AccountOperation AS operationRow ON operationRow.OperationId = proof.OperationId
            WHERE operationRow.TargetUserId = {userId} AND proof.UsedAtUtc IS NULL AND proof.RevokedAtUtc IS NULL;
            DELETE FROM [account].PendingEmailChange WHERE UserId = {userId};
            """, cancellationToken);
    }

    // SendAsync — отправляет данные и проверяет ответ.
    // Вход: recipient — Recipient; kind — разновидность объекта; token — маркер подтверждения; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    private async Task SendAsync(string recipient, string kind, string token, CancellationToken cancellationToken)
    {
        var host = configuration["Mail:Smtp:Host"];
        var from = configuration["Mail:From"];
        if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(from))
            throw new FeatureStoreException(503, "mail_delivery_not_configured");
        var port = int.TryParse(configuration["Mail:Smtp:Port"], out var parsedPort) ? parsedPort : 587;
        using var client = new SmtpClient(host, port)
        {
            EnableSsl = !string.Equals(configuration["Mail:Smtp:EnableSsl"], "false", StringComparison.OrdinalIgnoreCase),
            DeliveryMethod = SmtpDeliveryMethod.Network
        };
        var username = configuration["Mail:Smtp:Username"];
        var password = configuration["Mail:Smtp:Password"];
        if (!string.IsNullOrWhiteSpace(username)) client.Credentials = new NetworkCredential(username, password);
        using var message = new MailMessage(from, recipient)
        {
            Subject = "ZaryaWebsite account security",
            Body = $"Operation: {kind}\r\n\r\nOne-time token (expires soon):\r\n{token}\r\n\r\nIf you did not request this operation, ignore this message.",
            IsBodyHtml = false
        };
        try { await client.SendMailAsync(message, cancellationToken); }
        catch (Exception error) when (error is SmtpException or InvalidOperationException)
        { throw new FeatureStoreException(503, "mail_delivery_failed"); }
    }

    // Класс OperationRow — представление данных Operation строку SQL.
    private sealed class OperationRow
    {
        public long? TargetUserId { get; init; }
        public Guid OperationId { get; init; }
        public string Kind { get; init; } = "";
        public string? RequestedEmail { get; init; }
    }
}
