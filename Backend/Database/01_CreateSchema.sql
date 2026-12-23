-- Модуль 01_CreateSchema.sql — таблицы и ограничения целостности.
USE [ZaryaWebsite];
GO

SET XACT_ABORT ON;

IF EXISTS (
    SELECT 1 FROM sys.schemas
    WHERE name IN (N'account', N'media', N'content', N'social', N'site', N'ops', N'rpt')
)
    THROW 51002, 'Run the initial schema script on an empty ZaryaWebsite database.', 1;

BEGIN TRANSACTION;

EXEC(N'CREATE SCHEMA [account] AUTHORIZATION dbo;');
EXEC(N'CREATE SCHEMA media AUTHORIZATION dbo;');
EXEC(N'CREATE SCHEMA content AUTHORIZATION dbo;');
EXEC(N'CREATE SCHEMA social AUTHORIZATION dbo;');
EXEC(N'CREATE SCHEMA site AUTHORIZATION dbo;');
EXEC(N'CREATE SCHEMA ops AUTHORIZATION dbo;');
EXEC(N'CREATE SCHEMA rpt AUTHORIZATION dbo;');

-- A01
CREATE TABLE [account].IdentityProvider (
    ProviderId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_IdentityProvider PRIMARY KEY,
    Issuer nvarchar(450) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_IdentityProvider_Issuer UNIQUE,
    CONSTRAINT CK_IdentityProvider_Issuer CHECK (LEN(Issuer) > 0)
);

-- A02
CREATE TABLE [account].[Role] (
    RoleCode varchar(16) NOT NULL CONSTRAINT PK_AccountRole PRIMARY KEY,
    [Name] nvarchar(80) NOT NULL,
    CONSTRAINT CK_AccountRole_Code CHECK (RoleCode IN ('user','moderator','admin','owner'))
);

-- A03
CREATE TABLE [account].UserAccount (
    UserId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_UserAccount PRIMARY KEY,
    PublicId nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_UserAccount_PublicId UNIQUE,
    ProviderId bigint NOT NULL CONSTRAINT FK_UserAccount_Provider REFERENCES [account].IdentityProvider(ProviderId),
    Subject nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL,
    RoleCode varchar(16) NOT NULL CONSTRAINT DF_UserAccount_Role DEFAULT 'user'
        CONSTRAINT FK_UserAccount_Role REFERENCES [account].[Role](RoleCode),
    [Status] varchar(16) NOT NULL CONSTRAINT DF_UserAccount_Status DEFAULT 'active',
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_UserAccount_Created DEFAULT SYSUTCDATETIME(),
    DeletedAtUtc datetime2(3) NULL,
    RV rowversion NOT NULL,
    CONSTRAINT UQ_UserAccount_Subject UNIQUE (ProviderId, Subject),
    CONSTRAINT CK_UserAccount_Identity CHECK (LEN(PublicId) > 0 AND LEN(Subject) > 0),
    CONSTRAINT CK_UserAccount_Status CHECK (
        ([Status] IN ('active','disabled') AND DeletedAtUtc IS NULL)
        OR ([Status] = 'deleted' AND DeletedAtUtc IS NOT NULL AND DeletedAtUtc >= CreatedAtUtc)
    )
);

-- M01, before A04 because profiles may refer to an image.
CREATE TABLE media.Asset (
    AssetId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_Asset PRIMARY KEY,
    PublicId nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_Asset_PublicId UNIQUE,
    OriginalFileName nvarchar(260) NOT NULL,
    StorageKey nvarchar(400) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_Asset_StorageKey UNIQUE,
    MimeType varchar(32) NOT NULL,
    SizeBytes int NOT NULL,
    Sha256 binary(32) NOT NULL,
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Asset_Created DEFAULT SYSUTCDATETIME(),
    CreatedByUserId bigint NULL CONSTRAINT FK_Asset_Creator REFERENCES [account].UserAccount(UserId),
    [State] varchar(16) NOT NULL CONSTRAINT DF_Asset_State DEFAULT 'staged',
    RV rowversion NOT NULL,
    CONSTRAINT CK_Asset_Names CHECK (LEN(PublicId) > 0 AND LEN(StorageKey) > 0 AND LEN(OriginalFileName) > 0),
    CONSTRAINT CK_Asset_Mime CHECK (MimeType IN ('image/jpeg','image/png','image/webp')),
    CONSTRAINT CK_Asset_Size CHECK (SizeBytes BETWEEN 1 AND 5242880),
    CONSTRAINT CK_Asset_State CHECK ([State] IN ('staged','ready','deleting','deleted'))
);

-- M02
CREATE TABLE media.PublicSettings (
    SettingsId tinyint NOT NULL CONSTRAINT DF_PublicSettings_Id DEFAULT 1 CONSTRAINT PK_PublicSettings PRIMARY KEY,
    DefaultNewsCoverId bigint NOT NULL CONSTRAINT FK_PublicSettings_Cover REFERENCES media.Asset(AssetId),
    CONSTRAINT CK_PublicSettings_Id CHECK (SettingsId = 1)
);

-- A04
CREATE TABLE [account].UserProfile (
    UserId bigint NOT NULL CONSTRAINT PK_UserProfile PRIMARY KEY
        CONSTRAINT FK_UserProfile_User REFERENCES [account].UserAccount(UserId),
    DisplayName nvarchar(60) COLLATE Latin1_General_100_CI_AS_SC NULL,
    AvatarMediaId bigint NULL CONSTRAINT FK_UserProfile_Avatar REFERENCES media.Asset(AssetId),
    UpdatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_UserProfile_Updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_UserProfile_DisplayName CHECK (DisplayName IS NULL OR LEN(TRIM(DisplayName)) BETWEEN 3 AND 30)
);

-- A05
CREATE TABLE [account].WebSession (
    SessionId uniqueidentifier NOT NULL CONSTRAINT DF_WebSession_Id DEFAULT NEWID() CONSTRAINT PK_WebSession PRIMARY KEY,
    UserId bigint NOT NULL CONSTRAINT FK_WebSession_User REFERENCES [account].UserAccount(UserId),
    TicketCipher varbinary(max) NOT NULL,
    IssuedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_WebSession_Issued DEFAULT SYSUTCDATETIME(),
    ExpiresAtUtc datetime2(3) NOT NULL,
    RevokedAtUtc datetime2(3) NULL,
    RV rowversion NOT NULL,
    CONSTRAINT CK_WebSession_Expiry CHECK (
        ExpiresAtUtc > IssuedAtUtc AND (RevokedAtUtc IS NULL OR RevokedAtUtc >= IssuedAtUtc)
    ),
    CONSTRAINT CK_WebSession_Ticket CHECK (DATALENGTH(TicketCipher) > 0)
);

-- A06
CREATE TABLE [account].AccountOperation (
    OperationId uniqueidentifier NOT NULL CONSTRAINT DF_AccountOperation_Id DEFAULT NEWID()
        CONSTRAINT PK_AccountOperation PRIMARY KEY,
    TargetUserId bigint NULL CONSTRAINT FK_AccountOperation_Target REFERENCES [account].UserAccount(UserId),
    RequestedByUserId bigint NULL CONSTRAINT FK_AccountOperation_Requester REFERENCES [account].UserAccount(UserId),
    VerifiedByUserId bigint NULL CONSTRAINT FK_AccountOperation_Verifier REFERENCES [account].UserAccount(UserId),
    Kind varchar(32) NOT NULL,
    [State] varchar(16) NOT NULL CONSTRAINT DF_AccountOperation_State DEFAULT 'pending',
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_AccountOperation_Created DEFAULT SYSUTCDATETIME(),
    ExpiresAtUtc datetime2(3) NULL,
    VerifiedAtUtc datetime2(3) NULL,
    CompletedAtUtc datetime2(3) NULL,
    RV rowversion NOT NULL,
    CONSTRAINT CK_AccountOperation_State CHECK ([State] IN ('pending','verified','completed','failed','cancelled')),
    CONSTRAINT CK_AccountOperation_Dates CHECK (
        (ExpiresAtUtc IS NULL OR ExpiresAtUtc > CreatedAtUtc)
        AND (VerifiedAtUtc IS NULL OR VerifiedAtUtc >= CreatedAtUtc)
        AND (CompletedAtUtc IS NULL OR CompletedAtUtc >= CreatedAtUtc)
    )
);

-- A07
CREATE TABLE [account].OperationProof (
    ProofId uniqueidentifier NOT NULL CONSTRAINT DF_OperationProof_Id DEFAULT NEWID() CONSTRAINT PK_OperationProof PRIMARY KEY,
    OperationId uniqueidentifier NOT NULL
        CONSTRAINT FK_OperationProof_Operation REFERENCES [account].AccountOperation(OperationId),
    Kind varchar(32) NOT NULL,
    TokenDigest binary(32) NOT NULL CONSTRAINT UQ_OperationProof_Token UNIQUE,
    ExpiresAtUtc datetime2(3) NOT NULL,
    UsedAtUtc datetime2(3) NULL,
    RevokedAtUtc datetime2(3) NULL,
    CONSTRAINT CK_OperationProof_Used CHECK (UsedAtUtc IS NULL OR UsedAtUtc < ExpiresAtUtc)
);

-- A08
CREATE TABLE [account].OwnerEmergencyKey (
    UserId bigint NOT NULL CONSTRAINT PK_OwnerEmergencyKey PRIMARY KEY
        CONSTRAINT FK_OwnerEmergencyKey_User REFERENCES [account].UserAccount(UserId),
    KeyDigest binary(32) NOT NULL,
    RotatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_OwnerEmergencyKey_Rotated DEFAULT SYSUTCDATETIME(),
    RevokedAtUtc datetime2(3) NULL,
    CONSTRAINT CK_OwnerEmergencyKey_Dates CHECK (RevokedAtUtc IS NULL OR RevokedAtUtc >= RotatedAtUtc)
);

-- A09
CREATE TABLE [account].PendingEmailChange (
    UserId bigint NOT NULL CONSTRAINT PK_PendingEmailChange PRIMARY KEY
        CONSTRAINT FK_PendingEmailChange_User REFERENCES [account].UserAccount(UserId),
    OperationId uniqueidentifier NOT NULL CONSTRAINT UQ_PendingEmailChange_Operation UNIQUE
        CONSTRAINT FK_PendingEmailChange_Operation REFERENCES [account].AccountOperation(OperationId),
    RequestedEmail nvarchar(320) NOT NULL,
    CONSTRAINT CK_PendingEmailChange_Email CHECK (LEN(TRIM(RequestedEmail)) > 0)
);

-- A10
CREATE TABLE [account].AccountDeletion (
    OperationId uniqueidentifier NOT NULL CONSTRAINT PK_AccountDeletion PRIMARY KEY
        CONSTRAINT FK_AccountDeletion_Operation REFERENCES [account].AccountOperation(OperationId),
    CommentAction varchar(16) NOT NULL,
    CONSTRAINT CK_AccountDeletion_Action CHECK (CommentAction IN ('anonymize','erase'))
);

-- A11/A12: application-managed second factor for ordinary accounts. Staff may additionally
-- require Keycloak OTP at the identity provider; these records never replace that policy.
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

CREATE TABLE [account].RecoveryCode (
    UserId bigint NOT NULL CONSTRAINT FK_RecoveryCode_User REFERENCES [account].UserAccount(UserId),
    CodeDigest binary(32) NOT NULL CONSTRAINT PK_RecoveryCode PRIMARY KEY,
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_RecoveryCode_Created DEFAULT SYSUTCDATETIME(),
    UsedAtUtc datetime2(3) NULL,
    CONSTRAINT CK_RecoveryCode_Used CHECK (UsedAtUtc IS NULL OR UsedAtUtc >= CreatedAtUtc)
);
CREATE INDEX IX_RecoveryCode_User ON [account].RecoveryCode(UserId, UsedAtUtc);

-- C01
CREATE TABLE content.Material (
    MaterialId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_Material PRIMARY KEY,
    Kind varchar(8) NOT NULL,
    PublicId nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL,
    AuthorId bigint NULL CONSTRAINT FK_Material_Author REFERENCES [account].UserAccount(UserId),
    [Status] varchar(16) NOT NULL CONSTRAINT DF_Material_Status DEFAULT 'draft',
    CommentsEnabled bit NOT NULL CONSTRAINT DF_Material_CommentsEnabled DEFAULT 0,
    FirstPublishedAtUtc datetime2(3) NULL,
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Material_Created DEFAULT SYSUTCDATETIME(),
    EditVersion bigint NOT NULL CONSTRAINT DF_Material_EditVersion DEFAULT 1,
    RV rowversion NOT NULL,
    CONSTRAINT UQ_Material_Kind_PublicId UNIQUE (Kind, PublicId),
    CONSTRAINT CK_Material_Kind CHECK (Kind IN ('news','update')),
    CONSTRAINT CK_Material_PublicId CHECK (LEN(PublicId) > 0),
    CONSTRAINT CK_Material_Status CHECK ([Status] IN ('draft','scheduled','published','unpublished','trashed')),
    CONSTRAINT CK_Material_PublishedDate CHECK (
        ([Status] NOT IN ('published','unpublished') OR FirstPublishedAtUtc IS NOT NULL)
        AND ([Status] <> 'scheduled' OR FirstPublishedAtUtc IS NULL)
    ),
    CONSTRAINT CK_Material_EditVersion CHECK (EditVersion >= 1)
);

-- C02
CREATE TABLE content.News (
    MaterialId bigint NOT NULL CONSTRAINT PK_News PRIMARY KEY
        CONSTRAINT FK_News_Material REFERENCES content.Material(MaterialId)
);

-- C03
CREATE TABLE content.MaterialContent (
    MaterialId bigint NOT NULL CONSTRAINT FK_MaterialContent_Material REFERENCES content.Material(MaterialId),
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    Title nvarchar(400) COLLATE Latin1_General_100_CI_AS_SC NULL,
    Summary nvarchar(2000) COLLATE Latin1_General_100_CI_AS_SC NULL,
    CoverMediaId bigint NULL CONSTRAINT FK_MaterialContent_Cover REFERENCES media.Asset(AssetId),
    SavedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_MaterialContent_Saved DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_MaterialContent PRIMARY KEY (MaterialId, Slot),
    CONSTRAINT CK_MaterialContent_Slot CHECK (Slot IN ('D','P')),
    CONSTRAINT CK_MaterialContent_Length CHECK (LEN(Title + N'.') - 1 <= 200 AND LEN(Summary + N'.') - 1 <= 1000),
    CONSTRAINT CK_MaterialContent_PublishedFields CHECK (
        Slot = 'D' OR (Title IS NOT NULL AND LEN(TRIM(Title)) > 0 AND Summary IS NOT NULL AND LEN(TRIM(Summary)) > 0)
    )
);

-- C04
CREATE TABLE content.NewsContent (
    MaterialId bigint NOT NULL CONSTRAINT FK_NewsContent_News REFERENCES content.News(MaterialId),
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    BodyMarkdown nvarchar(max) COLLATE Latin1_General_100_CI_AS_SC NULL,
    CoverAlt nvarchar(max) NULL,
    CoverCaption nvarchar(max) NULL,
    CONSTRAINT PK_NewsContent PRIMARY KEY (MaterialId, Slot),
    CONSTRAINT FK_NewsContent_Content FOREIGN KEY (MaterialId, Slot) REFERENCES content.MaterialContent(MaterialId, Slot),
    CONSTRAINT CK_NewsContent_Length CHECK (DATALENGTH(BodyMarkdown) <= 400000 AND LEN(BodyMarkdown + N'.') - 1 <= 100000),
    CONSTRAINT CK_NewsContent_PublishedFields CHECK (
        Slot = 'D' OR (BodyMarkdown IS NOT NULL AND LEN(TRIM(BodyMarkdown)) > 0)
    )
);

-- C05
CREATE TABLE content.UpdateContent (
    MaterialId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    VersionLabel nvarchar(160) COLLATE Latin1_General_100_CI_AS_SC NULL,
    ReleaseDate date NULL,
    CONSTRAINT PK_UpdateContent PRIMARY KEY (MaterialId, Slot),
    CONSTRAINT FK_UpdateContent_Content FOREIGN KEY (MaterialId, Slot) REFERENCES content.MaterialContent(MaterialId, Slot),
    CONSTRAINT CK_UpdateContent_VersionLength CHECK (LEN(VersionLabel + N'.') - 1 <= 80),
    CONSTRAINT CK_UpdateContent_PublishedFields CHECK (
        Slot = 'D' OR (VersionLabel IS NOT NULL AND LEN(TRIM(VersionLabel)) > 0)
    )
);

-- C06
CREATE TABLE content.UpdateSectionType (
    Code varchar(16) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT PK_UpdateSectionType PRIMARY KEY,
    SortOrder tinyint NOT NULL CONSTRAINT UQ_UpdateSectionType_SortOrder UNIQUE,
    CONSTRAINT CK_UpdateSectionType_Code CHECK (Code IN ('newFeatures','changes','fixes','balance')),
    CONSTRAINT CK_UpdateSectionType_SortOrder CHECK (SortOrder BETWEEN 1 AND 4)
);

-- C07
CREATE TABLE content.UpdateSection (
    MaterialId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    SectionCode varchar(16) COLLATE Latin1_General_100_BIN2 NOT NULL
        CONSTRAINT FK_UpdateSection_Type REFERENCES content.UpdateSectionType(Code),
    BodyMarkdown nvarchar(max) COLLATE Latin1_General_100_CI_AS_SC NOT NULL,
    CONSTRAINT PK_UpdateSection PRIMARY KEY (MaterialId, Slot, SectionCode),
    CONSTRAINT FK_UpdateSection_Content FOREIGN KEY (MaterialId, Slot) REFERENCES content.UpdateContent(MaterialId, Slot),
    CONSTRAINT CK_UpdateSection_Body CHECK (
        LEN(TRIM(BodyMarkdown)) > 0 AND DATALENGTH(BodyMarkdown) <= 120000 AND LEN(BodyMarkdown + N'.') - 1 <= 30000
    )
);

-- C08
CREATE TABLE content.InlineMedia (
    MaterialId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    AssetId bigint NOT NULL CONSTRAINT FK_InlineMedia_Asset REFERENCES media.Asset(AssetId),
    CONSTRAINT PK_InlineMedia PRIMARY KEY (MaterialId, Slot, AssetId),
    CONSTRAINT FK_InlineMedia_Content FOREIGN KEY (MaterialId, Slot) REFERENCES content.NewsContent(MaterialId, Slot)
);

-- C09
CREATE TABLE content.PublicationSchedule (
    MaterialId bigint NOT NULL CONSTRAINT PK_PublicationSchedule PRIMARY KEY
        CONSTRAINT FK_PublicationSchedule_Material REFERENCES content.Material(MaterialId),
    RunAtUtc datetime2(3) NOT NULL,
    ExpectedEditVersion bigint NOT NULL,
    RequestedByUserId bigint NOT NULL CONSTRAINT FK_PublicationSchedule_Requester REFERENCES [account].UserAccount(UserId),
    RequestedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_PublicationSchedule_Requested DEFAULT SYSUTCDATETIME(),
    Attempts int NOT NULL CONSTRAINT DF_PublicationSchedule_Attempts DEFAULT 0,
    NextAttemptAtUtc datetime2(3) NOT NULL,
    LastErrorCode varchar(64) NULL,
    CONSTRAINT CK_PublicationSchedule_Version CHECK (ExpectedEditVersion >= 1),
    CONSTRAINT CK_PublicationSchedule_Attempts CHECK (Attempts >= 0),
    CONSTRAINT CK_PublicationSchedule_Dates CHECK (RunAtUtc > RequestedAtUtc AND NextAttemptAtUtc >= RunAtUtc)
);

-- C10
CREATE TABLE content.Revision (
    MaterialId bigint NOT NULL CONSTRAINT FK_Revision_Material REFERENCES content.Material(MaterialId),
    RevisionNo int NOT NULL,
    PublicId nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_Revision_PublicId UNIQUE,
    CreatedByUserId bigint NULL CONSTRAINT FK_Revision_Creator REFERENCES [account].UserAccount(UserId),
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Revision_Created DEFAULT SYSUTCDATETIME(),
    RestoredFromNo int NULL,
    CONSTRAINT PK_Revision PRIMARY KEY (MaterialId, RevisionNo),
    CONSTRAINT FK_Revision_RestoredFrom FOREIGN KEY (MaterialId, RestoredFromNo)
        REFERENCES content.Revision(MaterialId, RevisionNo),
    CONSTRAINT CK_Revision_Numbers CHECK (RevisionNo >= 1 AND (RestoredFromNo IS NULL OR RestoredFromNo < RevisionNo)),
    CONSTRAINT CK_Revision_PublicId CHECK (LEN(PublicId) > 0)
);

-- C11
CREATE TABLE content.RevisionChange (
    MaterialId bigint NOT NULL,
    RevisionNo int NOT NULL,
    FieldPath nvarchar(160) COLLATE Latin1_General_100_BIN2 NOT NULL,
    ChangeKind varchar(8) NOT NULL,
    BeforeValue nvarchar(max) NULL,
    AfterValue nvarchar(max) NULL,
    CONSTRAINT PK_RevisionChange PRIMARY KEY (MaterialId, RevisionNo, FieldPath),
    CONSTRAINT FK_RevisionChange_Revision FOREIGN KEY (MaterialId, RevisionNo)
        REFERENCES content.Revision(MaterialId, RevisionNo),
    CONSTRAINT CK_RevisionChange_Path CHECK (LEN(FieldPath) > 0),
    CONSTRAINT CK_RevisionChange_Values CHECK (
        (ChangeKind = 'added' AND BeforeValue IS NULL AND AfterValue IS NOT NULL)
        OR (ChangeKind = 'removed' AND BeforeValue IS NOT NULL AND AfterValue IS NULL)
        OR (ChangeKind = 'modified' AND BeforeValue IS NOT NULL AND AfterValue IS NOT NULL)
    ),
    CONSTRAINT CK_RevisionChange_Json CHECK (
        (BeforeValue IS NULL OR ISJSON(BeforeValue, VALUE) = 1 AND ISJSON(BeforeValue, OBJECT) = 0 AND ISJSON(BeforeValue, ARRAY) = 0)
        AND (AfterValue IS NULL OR ISJSON(AfterValue, VALUE) = 1 AND ISJSON(AfterValue, OBJECT) = 0 AND ISJSON(AfterValue, ARRAY) = 0)
    )
);

-- C12
CREATE TABLE content.RevisionMedia (
    MaterialId bigint NOT NULL,
    RevisionNo int NOT NULL,
    AssetId bigint NOT NULL CONSTRAINT FK_RevisionMedia_Asset REFERENCES media.Asset(AssetId),
    UsageKind varchar(8) NOT NULL,
    CONSTRAINT PK_RevisionMedia PRIMARY KEY (MaterialId, RevisionNo, AssetId, UsageKind),
    CONSTRAINT FK_RevisionMedia_Revision FOREIGN KEY (MaterialId, RevisionNo)
        REFERENCES content.Revision(MaterialId, RevisionNo),
    CONSTRAINT CK_RevisionMedia_Usage CHECK (UsageKind IN ('cover','inline'))
);

-- C13
CREATE TABLE content.DraftRestoreSource (
    MaterialId bigint NOT NULL CONSTRAINT PK_DraftRestoreSource PRIMARY KEY
        CONSTRAINT FK_DraftRestoreSource_Material REFERENCES content.Material(MaterialId),
    SourceRevisionNo int NOT NULL,
    CONSTRAINT FK_DraftRestoreSource_Revision FOREIGN KEY (MaterialId, SourceRevisionNo)
        REFERENCES content.Revision(MaterialId, RevisionNo)
);

-- S01
CREATE TABLE social.Comment (
    CommentId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_Comment PRIMARY KEY,
    PublicId nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_Comment_PublicId UNIQUE,
    MaterialId bigint NOT NULL CONSTRAINT FK_Comment_Material REFERENCES content.Material(MaterialId),
    AuthorId bigint NULL CONSTRAINT FK_Comment_Author REFERENCES [account].UserAccount(UserId),
    RootId bigint NULL,
    ReplyToCommentId bigint NULL,
    Body nvarchar(2000) COLLATE Latin1_General_100_CI_AS_SC NULL,
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Comment_Created DEFAULT SYSUTCDATETIME(),
    EditedAtUtc datetime2(3) NULL,
    RemovedAtUtc datetime2(3) NULL,
    RV rowversion NOT NULL,
    CONSTRAINT UQ_Comment_Material_Comment UNIQUE (MaterialId, CommentId),
    CONSTRAINT FK_Comment_Root FOREIGN KEY (MaterialId, RootId) REFERENCES social.Comment(MaterialId, CommentId),
    CONSTRAINT FK_Comment_ReplyTo FOREIGN KEY (MaterialId, ReplyToCommentId) REFERENCES social.Comment(MaterialId, CommentId),
    CONSTRAINT CK_Comment_PublicId CHECK (LEN(PublicId) > 0),
    CONSTRAINT CK_Comment_Thread CHECK (
        (RootId IS NULL AND ReplyToCommentId IS NULL)
        OR (RootId IS NOT NULL AND ReplyToCommentId IS NOT NULL AND RootId <> CommentId AND ReplyToCommentId <> CommentId)
    ),
    CONSTRAINT CK_Comment_Body CHECK (
        (RemovedAtUtc IS NULL AND Body IS NOT NULL AND LEN(TRIM(Body)) > 0 AND LEN(CONVERT(nvarchar(max), Body) + N'.') - 1 <= 1000)
        OR (RemovedAtUtc IS NOT NULL AND Body IS NULL)
    ),
    CONSTRAINT CK_Comment_Dates CHECK (
        (EditedAtUtc IS NULL OR EditedAtUtc >= CreatedAtUtc) AND (RemovedAtUtc IS NULL OR RemovedAtUtc >= CreatedAtUtc)
    )
);

-- S02
CREATE TABLE social.CommentVisibility (
    CommentId bigint NOT NULL CONSTRAINT PK_CommentVisibility PRIMARY KEY
        CONSTRAINT FK_CommentVisibility_Comment REFERENCES social.Comment(CommentId),
    HiddenAtUtc datetime2(3) NOT NULL CONSTRAINT DF_CommentVisibility_Hidden DEFAULT SYSUTCDATETIME(),
    HiddenById bigint NOT NULL CONSTRAINT FK_CommentVisibility_Moderator REFERENCES [account].UserAccount(UserId),
    Reason nvarchar(1000) NULL
);

-- S03
CREATE TABLE social.CommentRestriction (
    UserId bigint NOT NULL CONSTRAINT PK_CommentRestriction PRIMARY KEY
        CONSTRAINT FK_CommentRestriction_User REFERENCES [account].UserAccount(UserId),
    RestrictedById bigint NOT NULL CONSTRAINT FK_CommentRestriction_Moderator REFERENCES [account].UserAccount(UserId),
    RestrictedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_CommentRestriction_Restricted DEFAULT SYSUTCDATETIME(),
    ExpiresAtUtc datetime2(3) NULL,
    Reason nvarchar(1000) NULL,
    RV rowversion NOT NULL,
    CONSTRAINT CK_CommentRestriction_Dates CHECK (ExpiresAtUtc IS NULL OR ExpiresAtUtc > RestrictedAtUtc)
);

-- S04
CREATE TABLE social.ReactionType (
    Code nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT PK_ReactionType PRIMARY KEY,
    Label nvarchar(100) NOT NULL,
    IconKey nvarchar(100) NOT NULL,
    SortOrder tinyint NOT NULL CONSTRAINT UQ_ReactionType_SortOrder UNIQUE,
    IsActive bit NOT NULL CONSTRAINT DF_ReactionType_Active DEFAULT 1,
    CONSTRAINT CK_ReactionType_Values CHECK (LEN(TRIM(Code)) > 0 AND LEN(TRIM(Label)) > 0 AND LEN(TRIM(IconKey)) > 0)
);

-- S05
CREATE TABLE social.NewsReaction (
    NewsId bigint NOT NULL CONSTRAINT FK_NewsReaction_News REFERENCES content.News(MaterialId),
    UserId bigint NOT NULL CONSTRAINT FK_NewsReaction_User REFERENCES [account].UserAccount(UserId),
    TypeCode nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL
        CONSTRAINT FK_NewsReaction_Type REFERENCES social.ReactionType(Code),
    UpdatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_NewsReaction_Updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_NewsReaction PRIMARY KEY (NewsId, UserId)
);

-- P01
CREATE TABLE site.Resource (
    ResourceId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_Resource PRIMARY KEY,
    Kind varchar(24) COLLATE Latin1_General_100_BIN2 NOT NULL,
    ResourceKey nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL,
    EditVersion bigint NOT NULL CONSTRAINT DF_Resource_EditVersion DEFAULT 1,
    RV rowversion NOT NULL,
    CONSTRAINT UQ_Resource_Kind_Key UNIQUE (Kind, ResourceKey),
    CONSTRAINT CK_Resource_Kind CHECK (Kind IN ('faqItem','faqOrder','presskit','gameSummary','worldMachineText')),
    CONSTRAINT CK_Resource_Key CHECK (
        LEN(ResourceKey) > 0 AND (Kind NOT IN ('faqOrder','presskit','gameSummary') OR ResourceKey = N'main')
    ),
    CONSTRAINT CK_Resource_EditVersion CHECK (EditVersion >= 1)
);

-- P02
CREATE TABLE site.Snapshot (
    ResourceId bigint NOT NULL CONSTRAINT FK_Snapshot_Resource REFERENCES site.Resource(ResourceId),
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    SavedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Snapshot_Saved DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_Snapshot PRIMARY KEY (ResourceId, Slot),
    CONSTRAINT CK_Snapshot_Slot CHECK (Slot IN ('D','P'))
);

-- P03
CREATE TABLE site.FaqItem (
    ResourceId bigint NOT NULL CONSTRAINT PK_FaqItem PRIMARY KEY
        CONSTRAINT FK_FaqItem_Resource REFERENCES site.Resource(ResourceId),
    PendingAction varchar(8) NULL,
    CONSTRAINT CK_FaqItem_Action CHECK (PendingAction IN ('upsert','delete'))
);

-- P04
CREATE TABLE site.FaqContent (
    ResourceId bigint NOT NULL CONSTRAINT FK_FaqContent_Item REFERENCES site.FaqItem(ResourceId),
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    Question nvarchar(1000) COLLATE Latin1_General_100_CI_AS_SC NULL,
    AnswerMarkdown nvarchar(max) COLLATE Latin1_General_100_CI_AS_SC NULL,
    CONSTRAINT PK_FaqContent PRIMARY KEY (ResourceId, Slot),
    CONSTRAINT FK_FaqContent_Snapshot FOREIGN KEY (ResourceId, Slot) REFERENCES site.Snapshot(ResourceId, Slot),
    CONSTRAINT CK_FaqContent_Length CHECK (
        LEN(Question + N'.') - 1 <= 500
        AND DATALENGTH(AnswerMarkdown) <= 120000 AND LEN(AnswerMarkdown + N'.') - 1 <= 30000
    ),
    CONSTRAINT CK_FaqContent_PublishedFields CHECK (
        Slot = 'D' OR (Question IS NOT NULL AND LEN(TRIM(Question)) > 0
            AND AnswerMarkdown IS NOT NULL AND LEN(TRIM(AnswerMarkdown)) > 0)
    )
);

-- P05
CREATE TABLE site.FaqOrderEntry (
    OrderResourceId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    FaqId bigint NOT NULL CONSTRAINT FK_FaqOrderEntry_Item REFERENCES site.FaqItem(ResourceId),
    Position int NOT NULL,
    CONSTRAINT PK_FaqOrderEntry PRIMARY KEY (OrderResourceId, Slot, FaqId),
    CONSTRAINT UQ_FaqOrderEntry_Position UNIQUE (OrderResourceId, Slot, Position),
    CONSTRAINT FK_FaqOrderEntry_Snapshot FOREIGN KEY (OrderResourceId, Slot) REFERENCES site.Snapshot(ResourceId, Slot),
    CONSTRAINT CK_FaqOrderEntry_Position CHECK (Position >= 0)
);

-- P06
CREATE TABLE site.GameSummary (
    ResourceId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    ShortDescription nvarchar(4000) COLLATE Latin1_General_100_CI_AS_SC NULL,
    Tagline nvarchar(600) COLLATE Latin1_General_100_CI_AS_SC NULL,
    CONSTRAINT PK_GameSummary PRIMARY KEY (ResourceId, Slot),
    CONSTRAINT FK_GameSummary_Snapshot FOREIGN KEY (ResourceId, Slot) REFERENCES site.Snapshot(ResourceId, Slot),
    CONSTRAINT CK_GameSummary_Length CHECK (
        LEN(CONVERT(nvarchar(max), ShortDescription) + N'.') - 1 <= 2000 AND LEN(Tagline + N'.') - 1 <= 300
    ),
    CONSTRAINT CK_GameSummary_PublishedFields CHECK (
        Slot = 'D' OR (ShortDescription IS NOT NULL AND LEN(TRIM(ShortDescription)) > 0)
    )
);

-- P07
CREATE TABLE site.WorldMachineText (
    ResourceId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    Title nvarchar(600) COLLATE Latin1_General_100_CI_AS_SC NULL,
    BodyMarkdown nvarchar(max) COLLATE Latin1_General_100_CI_AS_SC NULL,
    CONSTRAINT PK_WorldMachineText PRIMARY KEY (ResourceId, Slot),
    CONSTRAINT FK_WorldMachineText_Snapshot FOREIGN KEY (ResourceId, Slot) REFERENCES site.Snapshot(ResourceId, Slot),
    CONSTRAINT CK_WorldMachineText_Length CHECK (
        LEN(Title + N'.') - 1 <= 300
        AND DATALENGTH(BodyMarkdown) <= 200000 AND LEN(BodyMarkdown + N'.') - 1 <= 50000
    ),
    CONSTRAINT CK_WorldMachineText_PublishedFields CHECK (
        Slot = 'D' OR (Title IS NOT NULL AND LEN(TRIM(Title)) > 0
            AND BodyMarkdown IS NOT NULL AND LEN(TRIM(BodyMarkdown)) > 0)
    )
);

-- P08
CREATE TABLE site.WorldMachineGeneration (
    GenerationId tinyint NOT NULL CONSTRAINT DF_WorldMachineGeneration_Id DEFAULT 1
        CONSTRAINT PK_WorldMachineGeneration PRIMARY KEY,
    GenerationCode nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL,
    UpdatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_WorldMachineGeneration_Updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_WorldMachineGeneration_Id CHECK (GenerationId = 1),
    CONSTRAINT CK_WorldMachineGeneration_Code CHECK (LEN(GenerationCode) > 0)
);

-- P09
CREATE TABLE site.PressKit (
    ResourceId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    GameTitle nvarchar(400) NULL,
    ShortDescription nvarchar(max) NULL,
    LongDescription nvarchar(max) NULL,
    Genre nvarchar(300) NULL,
    ReleaseStatus nvarchar(300) NULL,
    TrailerUrl nvarchar(2048) NULL,
    PressEmail nvarchar(320) NULL,
    CONSTRAINT PK_PressKit PRIMARY KEY (ResourceId, Slot),
    CONSTRAINT FK_PressKit_Snapshot FOREIGN KEY (ResourceId, Slot) REFERENCES site.Snapshot(ResourceId, Slot),
    CONSTRAINT CK_PressKit_PublishedFields CHECK (
        Slot = 'D' OR (
            GameTitle IS NOT NULL AND LEN(TRIM(GameTitle)) > 0
            AND ShortDescription IS NOT NULL AND LEN(TRIM(ShortDescription)) > 0
            AND LongDescription IS NOT NULL AND LEN(TRIM(LongDescription)) > 0
            AND Genre IS NOT NULL AND LEN(TRIM(Genre)) > 0
            AND ReleaseStatus IS NOT NULL AND LEN(TRIM(ReleaseStatus)) > 0
        )
    )
);

-- P10
CREATE TABLE site.Platform (
    PlatformId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_Platform PRIMARY KEY,
    [Name] nvarchar(200) NOT NULL CONSTRAINT UQ_Platform_Name UNIQUE,
    CONSTRAINT CK_Platform_Name CHECK (LEN(TRIM([Name])) > 0)
);

-- P11
CREATE TABLE site.PressKitPlatform (
    ResourceId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    PlatformId bigint NOT NULL CONSTRAINT FK_PressKitPlatform_Platform REFERENCES site.Platform(PlatformId),
    Position int NOT NULL,
    CONSTRAINT PK_PressKitPlatform PRIMARY KEY (ResourceId, Slot, PlatformId),
    CONSTRAINT UQ_PressKitPlatform_Position UNIQUE (ResourceId, Slot, Position),
    CONSTRAINT FK_PressKitPlatform_Kit FOREIGN KEY (ResourceId, Slot) REFERENCES site.PressKit(ResourceId, Slot),
    CONSTRAINT CK_PressKitPlatform_Position CHECK (Position >= 0)
);

-- P12
CREATE TABLE site.PressKitLink (
    ResourceId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    Position int NOT NULL,
    Url nvarchar(2048) NOT NULL,
    CONSTRAINT PK_PressKitLink PRIMARY KEY (ResourceId, Slot, Position),
    CONSTRAINT FK_PressKitLink_Kit FOREIGN KEY (ResourceId, Slot) REFERENCES site.PressKit(ResourceId, Slot),
    CONSTRAINT CK_PressKitLink_Values CHECK (Position >= 0 AND LEN(TRIM(Url)) > 0)
);

-- P13
CREATE TABLE site.PressKitMedia (
    ResourceId bigint NOT NULL,
    Slot char(1) COLLATE Latin1_General_100_BIN2 NOT NULL,
    UsageKind varchar(16) NOT NULL,
    Position int NOT NULL,
    AssetId bigint NOT NULL CONSTRAINT FK_PressKitMedia_Asset REFERENCES media.Asset(AssetId),
    CONSTRAINT PK_PressKitMedia PRIMARY KEY (ResourceId, Slot, UsageKind, Position),
    CONSTRAINT UQ_PressKitMedia_Asset UNIQUE (ResourceId, Slot, UsageKind, AssetId),
    CONSTRAINT FK_PressKitMedia_Kit FOREIGN KEY (ResourceId, Slot) REFERENCES site.PressKit(ResourceId, Slot),
    CONSTRAINT CK_PressKitMedia_Usage CHECK (
        UsageKind IN ('logo','screenshot','art') AND Position >= 0 AND (UsageKind <> 'logo' OR Position = 0)
    )
);

-- P14
CREATE TABLE site.PressKitArchive (
    ArchiveId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_PressKitArchive PRIMARY KEY,
    PublicId nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_PressKitArchive_PublicId UNIQUE,
    ResourceId bigint NOT NULL CONSTRAINT FK_PressKitArchive_Resource REFERENCES site.Resource(ResourceId),
    StorageKey nvarchar(400) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_PressKitArchive_StorageKey UNIQUE,
    Sha256 binary(32) NOT NULL,
    SizeBytes bigint NOT NULL,
    PublishedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_PressKitArchive_Published DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_PressKitArchive_Resource_Archive UNIQUE (ResourceId, ArchiveId),
    CONSTRAINT CK_PressKitArchive_Values CHECK (SizeBytes > 0 AND LEN(PublicId) > 0 AND LEN(StorageKey) > 0)
);

-- P15
CREATE TABLE site.PressKitArchiveEntry (
    ArchiveId bigint NOT NULL CONSTRAINT FK_PressKitArchiveEntry_Archive REFERENCES site.PressKitArchive(ArchiveId),
    [Path] nvarchar(260) COLLATE Latin1_General_100_BIN2 NOT NULL,
    AssetId bigint NOT NULL CONSTRAINT FK_PressKitArchiveEntry_Asset REFERENCES media.Asset(AssetId),
    [FileName] nvarchar(260) NOT NULL,
    CONSTRAINT PK_PressKitArchiveEntry PRIMARY KEY (ArchiveId, [Path]),
    CONSTRAINT CK_PressKitArchiveEntry_Path CHECK (
        LEN([Path]) > 0 AND [Path] NOT LIKE N'/%' AND [Path] NOT LIKE N'%\%'
        AND [Path] NOT LIKE N'%:%' AND N'/' + [Path] + N'/' NOT LIKE N'%/../%'
        AND N'/' + [Path] + N'/' NOT LIKE N'%/./%' AND N'/' + [Path] + N'/' NOT LIKE N'%//%'
        AND LEN([FileName]) > 0
    )
);

-- P16
CREATE TABLE site.CurrentPressKitArchive (
    ResourceId bigint NOT NULL CONSTRAINT PK_CurrentPressKitArchive PRIMARY KEY
        CONSTRAINT FK_CurrentPressKitArchive_Resource REFERENCES site.Resource(ResourceId),
    ArchiveId bigint NOT NULL CONSTRAINT UQ_CurrentPressKitArchive_Archive UNIQUE,
    CONSTRAINT FK_CurrentPressKitArchive_Archive FOREIGN KEY (ResourceId, ArchiveId)
        REFERENCES site.PressKitArchive(ResourceId, ArchiveId)
);

-- T01
CREATE TABLE ops.AuditEvent (
    AuditId bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_AuditEvent PRIMARY KEY,
    ActorUserId bigint NULL CONSTRAINT FK_AuditEvent_Actor REFERENCES [account].UserAccount(UserId),
    EventCode varchar(64) COLLATE Latin1_General_100_BIN2 NOT NULL,
    EntityKind varchar(24) NOT NULL,
    EntityPublicId nvarchar(128) COLLATE Latin1_General_100_BIN2 NULL,
    Outcome varchar(16) NOT NULL,
    ReasonCode varchar(64) NULL,
    CorrelationId uniqueidentifier NOT NULL CONSTRAINT DF_AuditEvent_Correlation DEFAULT NEWID(),
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_AuditEvent_Created DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_AuditEvent_Outcome CHECK (Outcome IN ('succeeded','failed','rejected'))
);

-- T02
CREATE TABLE ops.Outbox (
    MessageId uniqueidentifier NOT NULL CONSTRAINT DF_Outbox_Id DEFAULT NEWID() CONSTRAINT PK_Outbox PRIMARY KEY,
    MessageKind varchar(48) NOT NULL,
    OperationId uniqueidentifier NULL CONSTRAINT FK_Outbox_Operation REFERENCES [account].AccountOperation(OperationId),
    Payload nvarchar(max) NOT NULL,
    DedupKey nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL CONSTRAINT UQ_Outbox_DedupKey UNIQUE,
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Outbox_Created DEFAULT SYSUTCDATETIME(),
    NextAttemptAtUtc datetime2(3) NOT NULL CONSTRAINT DF_Outbox_NextAttempt DEFAULT SYSUTCDATETIME(),
    AttemptCount int NOT NULL CONSTRAINT DF_Outbox_AttemptCount DEFAULT 0,
    LeaseUntilUtc datetime2(3) NULL,
    DeliveredAtUtc datetime2(3) NULL,
    LastErrorCode varchar(64) NULL,
    CONSTRAINT CK_Outbox_Values CHECK (ISJSON(Payload, OBJECT) = 1 AND AttemptCount >= 0 AND LEN(DedupKey) > 0)
);

-- T03
CREATE TABLE ops.PublicationBatch (
    BatchId uniqueidentifier NOT NULL CONSTRAINT DF_PublicationBatch_Id DEFAULT NEWID()
        CONSTRAINT PK_PublicationBatch PRIMARY KEY,
    ActorUserId bigint NOT NULL CONSTRAINT FK_PublicationBatch_Actor REFERENCES [account].UserAccount(UserId),
    OperationCode varchar(40) NOT NULL,
    IdempotencyKey nvarchar(128) COLLATE Latin1_General_100_BIN2 NOT NULL,
    RequestHash binary(32) NOT NULL,
    [State] varchar(16) NOT NULL CONSTRAINT DF_PublicationBatch_State DEFAULT 'in_progress',
    CreatedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_PublicationBatch_Created DEFAULT SYSUTCDATETIME(),
    LeaseUntilUtc datetime2(3) NULL,
    CompletedAtUtc datetime2(3) NULL,
    ExpiresAtUtc datetime2(3) NOT NULL,
    CONSTRAINT UQ_PublicationBatch_Idempotency UNIQUE (ActorUserId, OperationCode, IdempotencyKey),
    CONSTRAINT CK_PublicationBatch_State CHECK (
        ([State] = 'in_progress' AND CompletedAtUtc IS NULL)
        OR ([State] IN ('succeeded','failed') AND CompletedAtUtc IS NOT NULL)
    ),
    CONSTRAINT CK_PublicationBatch_Values CHECK (LEN(IdempotencyKey) >= 16 AND ExpiresAtUtc > CreatedAtUtc)
);

-- T04
CREATE TABLE ops.PublicationBatchItem (
    BatchId uniqueidentifier NOT NULL CONSTRAINT FK_PublicationBatchItem_Batch REFERENCES ops.PublicationBatch(BatchId),
    ResourceId bigint NOT NULL CONSTRAINT FK_PublicationBatchItem_Resource REFERENCES site.Resource(ResourceId),
    ExpectedEditVersion bigint NOT NULL,
    NewEditVersion bigint NULL,
    Position int NOT NULL,
    CONSTRAINT PK_PublicationBatchItem PRIMARY KEY (BatchId, ResourceId),
    CONSTRAINT UQ_PublicationBatchItem_Position UNIQUE (BatchId, Position),
    CONSTRAINT CK_PublicationBatchItem_Values CHECK (
        Position BETWEEN 0 AND 99 AND ExpectedEditVersion >= 1
        AND (NewEditVersion IS NULL OR NewEditVersion > ExpectedEditVersion)
    )
);

-- T05
CREATE TABLE rpt.DailyOperationalSummary (
    ReportDateUtc date NOT NULL,
    MetricCode varchar(32) COLLATE Latin1_General_100_BIN2 NOT NULL,
    MetricValue bigint NOT NULL,
    RefreshedAtUtc datetime2(3) NOT NULL CONSTRAINT DF_DailyOperationalSummary_Refreshed DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_DailyOperationalSummary PRIMARY KEY (ReportDateUtc, MetricCode),
    CONSTRAINT CK_DailyOperationalSummary_Value CHECK (MetricValue >= 0),
    CONSTRAINT CK_DailyOperationalSummary_Metric CHECK (
        MetricCode IN ('news_published','update_published','comment_hidden','comment_restored','comment_restricted')
    )
);

COMMIT TRANSACTION;
GO
