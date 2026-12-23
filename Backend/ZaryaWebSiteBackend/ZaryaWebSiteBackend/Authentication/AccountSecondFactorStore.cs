// Модуль AccountSecondFactorStore.cs — хранение второго фактора и резервных кодов.
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using ZaryaWebSite.StorageProvider;

namespace ZaryaWebSite.WebApi.Authentication;

// Класс AccountSecondFactorStore — хранение второго фактора и резервных кодов.
// Зависимости: database — подключение к данным; protection — защита данных сеанса.
public sealed class AccountSecondFactorStore(PublicationDbContext database, IDataProtectionProvider protection)
{
    private readonly IDataProtector protector = protection.CreateProtector("ZaryaWebsite.AccountSecondFactor.v1");

    // GetUserIdAsync — определяет внутренний ключ текущего пользователя.
    // Вход: issuer — поставщик удостоверения; subject — идентификатор у поставщика входа; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: long.
    public async Task<long> GetUserIdAsync(string issuer, string subject, CancellationToken cancellationToken)
    {
        var id = await database.Database.SqlQuery<long>($"""
            SELECT UserId AS Value FROM [account].UserAccount accountRow
            INNER JOIN [account].IdentityProvider provider ON provider.ProviderId = accountRow.ProviderId
            WHERE provider.Issuer = {issuer} AND accountRow.Subject = {subject} AND accountRow.[Status] = 'active'
            """).SingleOrDefaultAsync(cancellationToken);
        return id == 0 ? throw new FeatureStoreException(404, "account_not_found") : id;
    }

    // StartSetupAsync — начинает подключение второго фактора.
    // Вход: userId — ключ пользователя; binding — привязка подтверждения; username — логин пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: (string Secret, string OtpauthUrl).
    public async Task<(string Secret, string OtpauthUrl)> StartSetupAsync(long userId, string binding, string username,
        CancellationToken cancellationToken)
    {
        var enabled = await IsEnabledAsync(userId, cancellationToken);
        if (enabled) throw new FeatureStoreException(409, "two_factor_already_enabled");
        var secret = RandomNumberGenerator.GetBytes(20);
        var expiry = DateTime.UtcNow.AddMinutes(15);
        var cipher = protector.Protect(secret);
        var bindingDigest = SHA256.HashData(Encoding.UTF8.GetBytes(binding));
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            IF EXISTS (SELECT 1 FROM [account].SecondFactor WHERE UserId = {userId})
                UPDATE [account].SecondFactor SET PendingSecretCipher = {cipher}, PendingExpiresAtUtc = {expiry},
                    PendingSessionDigest = {bindingDigest}, UpdatedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId};
            ELSE INSERT [account].SecondFactor (UserId, PendingSecretCipher, PendingExpiresAtUtc, PendingSessionDigest)
                VALUES ({userId}, {cipher}, {expiry}, {bindingDigest});
            """, cancellationToken);
        var encoded = Base32.Encode(secret);
        var label = Uri.EscapeDataString($"ZaryaWebsite:{username}");
        var issuer = Uri.EscapeDataString("ZaryaWebsite");
        return (encoded, $"otpauth://totp/{label}?secret={encoded}&issuer={issuer}&algorithm=SHA1&digits=6&period=30");
    }

    // ConfirmSetupAsync — проверяет код и завершает настройку второго фактора.
    // Вход: userId — ключ пользователя; binding — привязка подтверждения; code — код операции или подтверждения; isOwner — Is владельца; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: (string[] RecoveryCodes, string? EmergencyKey) или null при отсутствии данных.
    public async Task<(string[] RecoveryCodes, string? EmergencyKey)> ConfirmSetupAsync(long userId, string binding, string code, bool isOwner,
        CancellationToken cancellationToken)
    {
        var row = await GetFactorAsync(userId, cancellationToken) ?? throw new FeatureStoreException(409, "two_factor_setup_missing");
        if (row.SecretCipher is not null) throw new FeatureStoreException(409, "two_factor_already_enabled");
        if (row.PendingSecretCipher is null || row.PendingExpiresAtUtc <= DateTime.UtcNow || row.PendingSessionDigest is null ||
            !CryptographicOperations.FixedTimeEquals(row.PendingSessionDigest, SHA256.HashData(Encoding.UTF8.GetBytes(binding))))
            throw new FeatureStoreException(409, "two_factor_setup_expired");
        var secret = protector.Unprotect(row.PendingSecretCipher);
        var counter = MatchTotpCounter(secret, code);
        if (counter is null) throw new FeatureStoreException(422, "invalid_two_factor_code");
        var codes = Enumerable.Range(0, 10).Select(_ => Convert.ToHexString(RandomNumberGenerator.GetBytes(16))).ToArray();
        var ownerKey = isOwner ? Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)) : null;
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        var secretCipher = protector.Protect(secret);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE [account].SecondFactor SET SecretCipher = {secretCipher}, EnabledAtUtc = SYSUTCDATETIME(), LastCounter = {counter},
                PendingSecretCipher = NULL, PendingExpiresAtUtc = NULL, PendingSessionDigest = NULL,
                UpdatedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId};
            DELETE FROM [account].RecoveryCode WHERE UserId = {userId};
            """, cancellationToken);
        foreach (var recoveryCode in codes)
        {
            var digest = SHA256.HashData(Encoding.UTF8.GetBytes(recoveryCode));
            await database.Database.ExecuteSqlInterpolatedAsync($"INSERT [account].RecoveryCode (UserId, CodeDigest) VALUES ({userId}, {digest});", cancellationToken);
        }
        if (ownerKey is not null)
        {
            var digest = SHA256.HashData(Encoding.UTF8.GetBytes(ownerKey));
            await database.Database.ExecuteSqlInterpolatedAsync($"""
                IF EXISTS (SELECT 1 FROM [account].OwnerEmergencyKey WHERE UserId = {userId})
                    UPDATE [account].OwnerEmergencyKey SET KeyDigest = {digest}, RotatedAtUtc = SYSUTCDATETIME(), RevokedAtUtc = NULL WHERE UserId = {userId};
                ELSE INSERT [account].OwnerEmergencyKey (UserId, KeyDigest) VALUES ({userId}, {digest});
                """, cancellationToken);
        }
        await tx.CommitAsync(cancellationToken);
        return (codes, ownerKey);
    }

    // IsEnabledAsync — проверяет, подключён ли второй фактор.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
    public async Task<bool> IsEnabledAsync(long userId, CancellationToken cancellationToken) =>
        await database.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN SecretCipher IS NULL THEN 0 ELSE 1 END AS bit) AS Value FROM [account].SecondFactor WHERE UserId = {userId}")
            .SingleOrDefaultAsync(cancellationToken);

    // VerifyAndConsumeAsync — проверяет подтверждение и исключает его повторное использование.
    // Вход: userId — ключ пользователя; method — способ выполнения запроса; code — код операции или подтверждения; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task VerifyAndConsumeAsync(long userId, string method, string code, CancellationToken cancellationToken)
    {
        var row = await GetFactorAsync(userId, cancellationToken) ?? throw new FeatureStoreException(409, "two_factor_not_enabled");
        if (row.SecretCipher is null) throw new FeatureStoreException(409, "two_factor_not_enabled");
        if (method == "totp")
        {
            var counter = MatchTotpCounter(protector.Unprotect(row.SecretCipher), code);
            if (counter is null) throw new FeatureStoreException(401, "invalid_two_factor_proof");
            var counterUpdated = await database.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE [account].SecondFactor SET LastCounter = {counter}, UpdatedAtUtc = SYSUTCDATETIME()
                WHERE UserId = {userId} AND (LastCounter IS NULL OR LastCounter < {counter});
                """, cancellationToken);
            if (counterUpdated == 0) throw new FeatureStoreException(401, "invalid_two_factor_proof");
            return;
        }
        if (method != "recovery_code") throw new FeatureStoreException(400, "invalid_two_factor_method");
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(code));
        var changed = await database.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE [account].RecoveryCode WITH (UPDLOCK, ROWLOCK) SET UsedAtUtc = SYSUTCDATETIME()
            WHERE UserId = {userId} AND CodeDigest = {digest} AND UsedAtUtc IS NULL;
            """, cancellationToken);
        if (changed == 0) throw new FeatureStoreException(401, "invalid_two_factor_proof");
    }

    // RotateRecoveryCodesAsync — заменяет резервные коды.
    // Вход: userId — ключ пользователя; method — способ выполнения запроса; proof — подтверждение второго фактора; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string[].
    public async Task<string[]> RotateRecoveryCodesAsync(long userId, string method, string proof, CancellationToken cancellationToken)
    {
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        await VerifyAndConsumeAsync(userId, method, proof, cancellationToken);
        var codes = Enumerable.Range(0, 10).Select(_ => Convert.ToHexString(RandomNumberGenerator.GetBytes(16))).ToArray();
        await database.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM [account].RecoveryCode WHERE UserId = {userId};", cancellationToken);
        foreach (var code in codes)
        {
            var digest = SHA256.HashData(Encoding.UTF8.GetBytes(code));
            await database.Database.ExecuteSqlInterpolatedAsync($"INSERT [account].RecoveryCode (UserId, CodeDigest) VALUES ({userId}, {digest});", cancellationToken);
        }
        await tx.CommitAsync(cancellationToken);
        return codes;
    }

    // DisableAsync — отключает второй фактор учётной записи.
    // Вход: userId — ключ пользователя; method — способ выполнения запроса; proof — подтверждение второго фактора; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task DisableAsync(long userId, string method, string proof, CancellationToken cancellationToken)
    {
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        await VerifyAndConsumeAsync(userId, method, proof, cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM [account].RecoveryCode WHERE UserId = {userId};
            UPDATE [account].SecondFactor SET SecretCipher = NULL, EnabledAtUtc = NULL,
                PendingSecretCipher = NULL, PendingExpiresAtUtc = NULL, PendingSessionDigest = NULL,
                LastCounter = NULL, UpdatedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId};
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
    }

    // ResetForAssistedRecoveryAsync — сбрасывает второй фактор при восстановлении через администратора.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string.
    public async Task<string> ResetForAssistedRecoveryAsync(long userId, CancellationToken cancellationToken)
    {
        var role = await database.Database.SqlQuery<string>($"SELECT RoleCode AS Value FROM [account].UserAccount WHERE UserId = {userId} AND [Status] = 'active'")
            .SingleOrDefaultAsync(cancellationToken);
        if (role is null) throw new FeatureStoreException(404, "account_not_found");
        if (role == "owner") throw new FeatureStoreException(403, "owner_recovery_requires_emergency_flow");
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM [account].RecoveryCode WHERE UserId = {userId};
            UPDATE [account].SecondFactor SET SecretCipher = NULL, EnabledAtUtc = NULL, LastCounter = NULL,
                PendingSecretCipher = NULL, PendingExpiresAtUtc = NULL, PendingSessionDigest = NULL,
                UpdatedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId};
            """, cancellationToken);
        return role;
    }

    // VerifyEmergencyKeyAsync — проверяет аварийный ключ.
    // Вход: userId — ключ пользователя; key — ключ поиска; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
    public async Task<bool> VerifyEmergencyKeyAsync(long userId, string key, CancellationToken cancellationToken)
    {
        var digest = await database.Database.SqlQuery<byte[]>($"SELECT KeyDigest AS Value FROM [account].OwnerEmergencyKey WHERE UserId = {userId} AND RevokedAtUtc IS NULL")
            .SingleOrDefaultAsync(cancellationToken);
        return digest is not null && CryptographicOperations.FixedTimeEquals(digest, SHA256.HashData(Encoding.UTF8.GetBytes(key)));
    }

    // HasEmergencyKeyAsync — проверяет наличие аварийный ключ.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: true при выполнении условия, иначе false.
    public Task<bool> HasEmergencyKeyAsync(long userId, CancellationToken cancellationToken) =>
        database.Database.SqlQuery<bool>($"SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM [account].OwnerEmergencyKey WHERE UserId = {userId} AND RevokedAtUtc IS NULL) THEN 1 ELSE 0 END AS bit) AS Value")
            .SingleAsync(cancellationToken);

    // RotateEmergencyKeyAsync — заменяет аварийный ключ.
    // Вход: userId — ключ пользователя; totpCode — Totp Code; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string.
    public async Task<string> RotateEmergencyKeyAsync(long userId, string totpCode, CancellationToken cancellationToken)
    {
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        await VerifyAndConsumeAsync(userId, "totp", totpCode, cancellationToken);
        var key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(key));
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            IF EXISTS (SELECT 1 FROM [account].OwnerEmergencyKey WHERE UserId = {userId})
                UPDATE [account].OwnerEmergencyKey SET KeyDigest = {digest}, RotatedAtUtc = SYSUTCDATETIME(), RevokedAtUtc = NULL WHERE UserId = {userId};
            ELSE INSERT [account].OwnerEmergencyKey (UserId, KeyDigest) VALUES ({userId}, {digest});
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
        return key;
    }

    // RotateEmergencyKeyAfterExternalProofAsync — перевыпускает аварийный ключ после внешнего подтверждения.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: string.
    public async Task<string> RotateEmergencyKeyAfterExternalProofAsync(long userId, CancellationToken cancellationToken)
    {
        var role = await database.Database.SqlQuery<string>($"SELECT RoleCode AS Value FROM [account].UserAccount WHERE UserId = {userId} AND [Status] = 'active'")
            .SingleOrDefaultAsync(cancellationToken);
        if (role != "owner") throw new FeatureStoreException(403, "owner_required");
        var key = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));
        var digest = SHA256.HashData(Encoding.UTF8.GetBytes(key));
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            IF EXISTS (SELECT 1 FROM [account].OwnerEmergencyKey WHERE UserId = {userId})
                UPDATE [account].OwnerEmergencyKey SET KeyDigest = {digest}, RotatedAtUtc = SYSUTCDATETIME(), RevokedAtUtc = NULL WHERE UserId = {userId};
            ELSE INSERT [account].OwnerEmergencyKey (UserId, KeyDigest) VALUES ({userId}, {digest});
            """, cancellationToken);
        return key;
    }

    // ResetOwnerForEmergencyRecoveryAsync — подготавливает аварийное восстановление владельца.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: задача без возвращаемого значения.
    public async Task ResetOwnerForEmergencyRecoveryAsync(long userId, CancellationToken cancellationToken)
    {
        var role = await database.Database.SqlQuery<string>($"SELECT RoleCode AS Value FROM [account].UserAccount WHERE UserId = {userId} AND [Status] = 'active'")
            .SingleOrDefaultAsync(cancellationToken);
        if (role != "owner") throw new FeatureStoreException(403, "owner_recovery_not_allowed");
        await using var tx = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            DELETE FROM [account].RecoveryCode WHERE UserId = {userId};
            UPDATE [account].SecondFactor SET SecretCipher = NULL, EnabledAtUtc = NULL, LastCounter = NULL,
                PendingSecretCipher = NULL, PendingExpiresAtUtc = NULL, PendingSessionDigest = NULL,
                UpdatedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId};
            UPDATE [account].OwnerEmergencyKey SET RevokedAtUtc = SYSUTCDATETIME() WHERE UserId = {userId} AND RevokedAtUtc IS NULL;
            """, cancellationToken);
        await tx.CommitAsync(cancellationToken);
    }

    // GetFactorAsync — получает второй фактор.
    // Вход: userId — ключ пользователя; cancellationToken — отмена запроса вызывающей стороной.
    // Результат: FactorRow? или null при отсутствии данных.
    private Task<FactorRow?> GetFactorAsync(long userId, CancellationToken cancellationToken) =>
        database.Database.SqlQuery<FactorRow>($"SELECT SecretCipher, PendingSecretCipher, PendingExpiresAtUtc, PendingSessionDigest, LastCounter FROM [account].SecondFactor WHERE UserId = {userId}")
            .SingleOrDefaultAsync(cancellationToken);

    // VerifyTotp — проверяет одноразовый код приложения-аутентификатора.
    // Вход: secret — секрет для подтверждения; code — код операции или подтверждения.
    // Результат: true при выполнении условия, иначе false.
    public static bool VerifyTotp(byte[] secret, string code) => MatchTotpCounter(secret, code) is not null;

    // MatchTotpCounter — ищет временной интервал, которому соответствует одноразовый код.
    // Вход: secret — секрет для подтверждения; code — код операции или подтверждения.
    // Результат: long? или null при отсутствии данных.
    private static long? MatchTotpCounter(byte[] secret, string code)
    {
        if (code.Length != 6 || !code.All(char.IsAsciiDigit)) return null;
        var current = DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30;
        for (var offset = -1; offset <= 1; offset++)
        {
            var counter = BitConverter.GetBytes(System.Net.IPAddress.HostToNetworkOrder(current + offset));
            var hash = HMACSHA1.HashData(secret, counter);
            var start = hash[^1] & 0x0f;
            var value = ((hash[start] & 0x7f) << 24) | (hash[start + 1] << 16) | (hash[start + 2] << 8) | hash[start + 3];
            var expected = (value % 1_000_000).ToString("D6", CultureInfo.InvariantCulture);
            if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(code))) return current + offset;
        }
        return null;
    }

    // Класс FactorRow — представление данных второй фактор строку SQL.
    private sealed class FactorRow
    {
        public byte[]? SecretCipher { get; init; }
        public byte[]? PendingSecretCipher { get; init; }
        public DateTime? PendingExpiresAtUtc { get; init; }
        public byte[]? PendingSessionDigest { get; init; }
        public long? LastCounter { get; init; }
    }

    // Класс Base32 — представление данных Base 32.
    private static class Base32
    {
        private const string Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        // Encode — кодирует переданные байты.
        // Вход: data — данные для обработки.
        // Результат: string.
        public static string Encode(ReadOnlySpan<byte> data)
        {
            var output = new StringBuilder((data.Length * 8 + 4) / 5);
            var buffer = 0; var bits = 0;
            foreach (var value in data)
            {
                buffer = (buffer << 8) | value; bits += 8;
                while (bits >= 5) { output.Append(Alphabet[(buffer >> (bits - 5)) & 31]); bits -= 5; }
            }
            if (bits > 0) output.Append(Alphabet[(buffer << (5 - bits)) & 31]);
            return output.ToString();
        }
    }
}
