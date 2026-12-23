-- Модуль 04_CreateProcedures.sql — хранимые процедуры.
USE [ZaryaWebsite];
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE social.usp_SetNewsReaction
    @NewsId bigint,
    @UserId bigint,
    @TypeCode nvarchar(128)
AS
BEGIN
    SET NOCOUNT ON;
    IF @@TRANCOUNT <> 0
        THROW 51010, 'Call this procedure outside an existing transaction.', 1;

    SET XACT_ABORT ON;
    SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- The application checks the authenticated session and verified email before calling SQL.
        IF NOT EXISTS (
            SELECT 1 FROM [account].UserAccount WHERE UserId = @UserId AND [Status] = 'active'
        )
            THROW 51011, 'An active account is required.', 1;

        IF NOT EXISTS (
            SELECT 1
            FROM content.News AS news
            INNER JOIN content.Material AS material ON material.MaterialId = news.MaterialId
            INNER JOIN content.MaterialContent AS published
                ON published.MaterialId = material.MaterialId AND published.Slot = 'P'
            WHERE news.MaterialId = @NewsId
              AND material.Kind = 'news'
              AND material.[Status] = 'published'
              AND material.FirstPublishedAtUtc <= SYSUTCDATETIME()
        )
            THROW 51012, 'Published news was not found.', 1;

        IF NOT EXISTS (
            SELECT 1 FROM social.ReactionType WHERE Code = @TypeCode AND IsActive = 1
        )
            THROW 51013, 'The reaction type is unavailable.', 1;

        DECLARE @CurrentType nvarchar(128);
        SELECT @CurrentType = TypeCode
        FROM social.NewsReaction WITH (UPDLOCK)
        WHERE NewsId = @NewsId AND UserId = @UserId;

        IF @CurrentType IS NULL
            INSERT social.NewsReaction (NewsId, UserId, TypeCode) VALUES (@NewsId, @UserId, @TypeCode);
        ELSE IF @CurrentType COLLATE Latin1_General_100_BIN2 <> @TypeCode COLLATE Latin1_General_100_BIN2
            UPDATE social.NewsReaction
            SET TypeCode = @TypeCode, UpdatedAtUtc = SYSUTCDATETIME()
            WHERE NewsId = @NewsId AND UserId = @UserId;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO

CREATE OR ALTER PROCEDURE content.usp_TrashMaterial
    @MaterialId bigint,
    @ExpectedEditVersion bigint,
    @ActorId bigint,
    @CorrelationId uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @@TRANCOUNT <> 0
        THROW 51010, 'Call this procedure outside an existing transaction.', 1;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- MFA and authorization of the current HTTP session are checked by the application.
        IF NOT EXISTS (
            SELECT 1 FROM [account].UserAccount WITH (HOLDLOCK)
            WHERE UserId = @ActorId AND [Status] = 'active' AND RoleCode IN ('admin','owner')
        )
            THROW 51021, 'An active editor account is required.', 1;

        DECLARE @Status varchar(16), @EditVersion bigint, @Kind varchar(8), @PublicId nvarchar(128);
        SELECT @Status = [Status], @EditVersion = EditVersion, @Kind = Kind, @PublicId = PublicId
        FROM content.Material WITH (UPDLOCK, HOLDLOCK)
        WHERE MaterialId = @MaterialId;

        IF @EditVersion IS NULL
            THROW 51022, 'Material was not found.', 1;
        IF @ExpectedEditVersion IS NULL OR @ExpectedEditVersion < 1
            THROW 51023, 'An expected edit version is required.', 1;
        IF @EditVersion <> @ExpectedEditVersion
            THROW 51024, 'The expected edit version is stale.', 1;
        IF @Status = 'trashed'
            THROW 51025, 'The current material state does not allow this operation.', 1;

        DELETE content.PublicationSchedule WHERE MaterialId = @MaterialId;
        UPDATE content.Material
        SET [Status] = 'trashed', EditVersion = EditVersion + 1
        WHERE MaterialId = @MaterialId;

        INSERT ops.AuditEvent (ActorUserId, EventCode, EntityKind, EntityPublicId, Outcome, CorrelationId)
        VALUES (@ActorId, 'material_trashed', @Kind, @PublicId, 'succeeded', COALESCE(@CorrelationId, NEWID()));

        COMMIT TRANSACTION;
        SELECT @PublicId AS PublicId, 'trashed' AS [Status], @EditVersion + 1 AS EditVersion;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO

CREATE OR ALTER PROCEDURE content.usp_RestoreMaterial
    @MaterialId bigint,
    @ExpectedEditVersion bigint,
    @ActorId bigint,
    @CorrelationId uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @@TRANCOUNT <> 0
        THROW 51010, 'Call this procedure outside an existing transaction.', 1;
    SET XACT_ABORT ON;
    SET ANSI_WARNINGS ON;
    SET ARITHABORT ON;
    SET NUMERIC_ROUNDABORT OFF;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (
            SELECT 1 FROM [account].UserAccount WITH (HOLDLOCK)
            WHERE UserId = @ActorId AND [Status] = 'active' AND RoleCode IN ('admin','owner')
        )
            THROW 51021, 'An active editor account is required.', 1;

        DECLARE @Status varchar(16), @EditVersion bigint, @Kind varchar(8), @PublicId nvarchar(128);
        SELECT @Status = [Status], @EditVersion = EditVersion, @Kind = Kind, @PublicId = PublicId
        FROM content.Material WITH (UPDLOCK, HOLDLOCK)
        WHERE MaterialId = @MaterialId;

        IF @EditVersion IS NULL
            THROW 51022, 'Material was not found.', 1;
        IF @ExpectedEditVersion IS NULL OR @ExpectedEditVersion < 1
            THROW 51023, 'An expected edit version is required.', 1;
        IF @EditVersion <> @ExpectedEditVersion
            THROW 51024, 'The expected edit version is stale.', 1;
        IF @Status <> 'trashed'
            THROW 51025, 'The current material state does not allow this operation.', 1;

        IF NOT EXISTS (
            SELECT 1 FROM content.MaterialContent WHERE MaterialId = @MaterialId AND Slot = 'D'
        )
        BEGIN
            DELETE content.DraftRestoreSource WHERE MaterialId = @MaterialId;

            INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId)
            SELECT MaterialId, 'D', Title, Summary, CoverMediaId
            FROM content.MaterialContent
            WHERE MaterialId = @MaterialId AND Slot = 'P';

            IF @@ROWCOUNT = 0
                INSERT content.MaterialContent (MaterialId, Slot) VALUES (@MaterialId, 'D');
            ELSE IF @Kind = 'news'
            BEGIN
                INSERT content.NewsContent (MaterialId, Slot, BodyMarkdown, CoverAlt, CoverCaption)
                SELECT MaterialId, 'D', BodyMarkdown, CoverAlt, CoverCaption
                FROM content.NewsContent
                WHERE MaterialId = @MaterialId AND Slot = 'P';

                INSERT content.InlineMedia (MaterialId, Slot, AssetId)
                SELECT MaterialId, 'D', AssetId
                FROM content.InlineMedia
                WHERE MaterialId = @MaterialId AND Slot = 'P';
            END
            ELSE
            BEGIN
                INSERT content.UpdateContent (MaterialId, Slot, VersionLabel, ReleaseDate)
                SELECT MaterialId, 'D', VersionLabel, ReleaseDate
                FROM content.UpdateContent
                WHERE MaterialId = @MaterialId AND Slot = 'P';

                INSERT content.UpdateSection (MaterialId, Slot, SectionCode, BodyMarkdown)
                SELECT MaterialId, 'D', SectionCode, BodyMarkdown
                FROM content.UpdateSection
                WHERE MaterialId = @MaterialId AND Slot = 'P';
            END;
        END;

        DELETE content.PublicationSchedule WHERE MaterialId = @MaterialId;
        UPDATE content.Material
        SET [Status] = 'draft', EditVersion = EditVersion + 1
        WHERE MaterialId = @MaterialId;

        INSERT ops.AuditEvent (ActorUserId, EventCode, EntityKind, EntityPublicId, Outcome, CorrelationId)
        VALUES (@ActorId, 'material_restored', @Kind, @PublicId, 'succeeded', COALESCE(@CorrelationId, NEWID()));

        COMMIT TRANSACTION;
        SELECT @PublicId AS PublicId, 'draft' AS [Status], @EditVersion + 1 AS EditVersion;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO

CREATE OR ALTER PROCEDURE rpt.usp_RefreshDailyOperationalSummary
    @ReportDateUtc date = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @@TRANCOUNT <> 0
        THROW 51010, 'Call this procedure outside an existing transaction.', 1;
    SET XACT_ABORT ON;

    DECLARE @TodayUtc date = CONVERT(date, SYSUTCDATETIME());
    SET @ReportDateUtc = COALESCE(@ReportDateUtc, DATEADD(day, -1, @TodayUtc));
    IF @ReportDateUtc >= @TodayUtc
        THROW 51030, 'The report period must be a completed UTC day.', 1;

    DECLARE @StartUtc datetime2(3) = CONVERT(datetime2(3), @ReportDateUtc);
    DECLARE @EndUtc datetime2(3) = DATEADD(day, 1, @StartUtc);
    DECLARE @LockName nvarchar(255) = CONCAT(N'ZaryaWebsite.DailyOperationalSummary.', CONVERT(char(8), @ReportDateUtc, 112));
    DECLARE @LockResult int;
    DECLARE @RefreshedAtUtc datetime2(3);

    BEGIN TRY
        BEGIN TRANSACTION;

        EXEC @LockResult = sys.sp_getapplock @Resource = @LockName, @LockMode = 'Exclusive',
            @LockOwner = 'Transaction', @LockTimeout = 10000;
        IF @LockResult < 0
            THROW 51031, 'The daily summary is locked by another calculation.', 1;

        SET @RefreshedAtUtc = SYSUTCDATETIME();
        DELETE rpt.DailyOperationalSummary WHERE ReportDateUtc = @ReportDateUtc;

        INSERT rpt.DailyOperationalSummary (ReportDateUtc, MetricCode, MetricValue, RefreshedAtUtc)
        SELECT @ReportDateUtc, metric.Code, SUM(CONVERT(bigint, CASE WHEN activity.AuditId IS NULL THEN 0 ELSE 1 END)),
            @RefreshedAtUtc
        FROM (VALUES
            ('news_published'), ('update_published'), ('comment_hidden'), ('comment_restored'), ('comment_restricted')
        ) AS metric(Code)
        LEFT JOIN ops.AuditEvent AS activity
            ON activity.EventCode = metric.Code
            AND activity.Outcome = 'succeeded'
            AND activity.CreatedAtUtc >= @StartUtc
            AND activity.CreatedAtUtc < @EndUtc
        GROUP BY metric.Code;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;
END;
GO
