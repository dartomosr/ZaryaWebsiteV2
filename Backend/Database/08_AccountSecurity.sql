-- Модуль 08_AccountSecurity.sql — данные защиты аккаунта.
USE [ZaryaWebsite];
GO

SET XACT_ABORT ON;

IF OBJECT_ID(N'account.SecondFactor', N'U') IS NULL
BEGIN
    CREATE TABLE [account].SecondFactor (
        UserId bigint NOT NULL CONSTRAINT PK_SecondFactor PRIMARY KEY
            CONSTRAINT FK_SecondFactor_User REFERENCES [account].UserAccount(UserId),
        SecretCipher varbinary(512) NULL,
        PendingSecretCipher varbinary(512) NULL,
        PendingExpiresAtUtc datetime2(3) NULL,
        PendingSessionDigest binary(32) NULL,
        EnabledAtUtc datetime2(3) NULL,
        LastCounter bigint NULL,
        UpdatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_SecondFactor_Updated DEFAULT SYSUTCDATETIME(),
        CONSTRAINT CK_SecondFactor_Pending CHECK (
            (PendingSecretCipher IS NULL AND PendingExpiresAtUtc IS NULL AND PendingSessionDigest IS NULL)
            OR (PendingSecretCipher IS NOT NULL AND PendingExpiresAtUtc IS NOT NULL AND PendingSessionDigest IS NOT NULL)
        ),
        CONSTRAINT CK_SecondFactor_Enabled CHECK ((SecretCipher IS NULL AND EnabledAtUtc IS NULL) OR (SecretCipher IS NOT NULL AND EnabledAtUtc IS NOT NULL))
    );
END;
GO

IF OBJECT_ID(N'account.RecoveryCode', N'U') IS NULL
BEGIN
    CREATE TABLE [account].RecoveryCode (
        UserId bigint NOT NULL CONSTRAINT FK_RecoveryCode_User REFERENCES [account].UserAccount(UserId),
        CodeDigest binary(32) NOT NULL CONSTRAINT PK_RecoveryCode PRIMARY KEY,
        CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_RecoveryCode_Created DEFAULT SYSUTCDATETIME(),
        UsedAtUtc datetime2(3) NULL,
        CONSTRAINT CK_RecoveryCode_Used CHECK (UsedAtUtc IS NULL OR UsedAtUtc >= CreatedAtUtc)
    );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'account.RecoveryCode') AND name = N'IX_RecoveryCode_User')
    CREATE INDEX IX_RecoveryCode_User ON [account].RecoveryCode(UserId, UsedAtUtc);
GO

GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].SecondFactor TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].RecoveryCode TO zarya_runtime;
GO
