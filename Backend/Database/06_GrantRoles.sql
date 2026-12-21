USE [ZaryaWebsite];
GO

SET XACT_ABORT ON;

IF EXISTS (
    SELECT 1 FROM sys.database_principals
    WHERE name IN (N'zarya_migrator', N'zarya_runtime', N'zarya_worker', N'zarya_report_reader')
      AND [type] <> 'R'
)
    THROW 51050, 'A principal already uses a required database role name.', 1;

BEGIN TRANSACTION;

IF DATABASE_PRINCIPAL_ID(N'zarya_migrator') IS NULL CREATE ROLE zarya_migrator AUTHORIZATION dbo;
IF DATABASE_PRINCIPAL_ID(N'zarya_runtime') IS NULL CREATE ROLE zarya_runtime AUTHORIZATION dbo;
IF DATABASE_PRINCIPAL_ID(N'zarya_worker') IS NULL CREATE ROLE zarya_worker AUTHORIZATION dbo;
IF DATABASE_PRINCIPAL_ID(N'zarya_report_reader') IS NULL CREATE ROLE zarya_report_reader AUTHORIZATION dbo;

-- First bootstrap (database, schemas and role membership) is performed by a database administrator.
GRANT CREATE TABLE, CREATE VIEW, CREATE PROCEDURE, CREATE FUNCTION TO zarya_migrator;
GRANT ALTER, REFERENCES, VIEW DEFINITION ON SCHEMA::[account] TO zarya_migrator;
GRANT ALTER, REFERENCES, VIEW DEFINITION ON SCHEMA::media TO zarya_migrator;
GRANT ALTER, REFERENCES, VIEW DEFINITION ON SCHEMA::content TO zarya_migrator;
GRANT ALTER, REFERENCES, VIEW DEFINITION ON SCHEMA::social TO zarya_migrator;
GRANT ALTER, REFERENCES, VIEW DEFINITION ON SCHEMA::site TO zarya_migrator;
GRANT ALTER, REFERENCES, VIEW DEFINITION ON SCHEMA::ops TO zarya_migrator;
GRANT ALTER, REFERENCES, VIEW DEFINITION ON SCHEMA::rpt TO zarya_migrator;
GRANT SELECT, INSERT ON OBJECT::[account].[Role] TO zarya_migrator;
GRANT SELECT, INSERT ON OBJECT::content.UpdateSectionType TO zarya_migrator;
GRANT SELECT, INSERT ON OBJECT::social.ReactionType TO zarya_migrator;
GRANT SELECT, INSERT ON OBJECT::site.Resource TO zarya_migrator;
GRANT SELECT, INSERT ON OBJECT::site.WorldMachineGeneration TO zarya_migrator;

-- Each ASP.NET operation still checks the current user's role, session and permissions.
GRANT SELECT ON SCHEMA::content TO zarya_runtime;
GRANT SELECT ON SCHEMA::social TO zarya_runtime;
GRANT SELECT ON SCHEMA::media TO zarya_runtime;
GRANT SELECT ON SCHEMA::site TO zarya_runtime;
GRANT SELECT ON OBJECT::[account].[Role] TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE ON OBJECT::[account].IdentityProvider TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE ON OBJECT::[account].UserAccount TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE ON OBJECT::[account].UserProfile TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].AccountOperation TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].OperationProof TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].PendingEmailChange TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].AccountDeletion TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].SecondFactor TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].RecoveryCode TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].OwnerEmergencyKey TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::[account].WebSession TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.Material TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.News TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.MaterialContent TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.NewsContent TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.UpdateContent TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.UpdateSection TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.Revision TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.RevisionChange TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.RevisionMedia TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.DraftRestoreSource TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.InlineMedia TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::content.PublicationSchedule TO zarya_runtime;
GRANT SELECT, INSERT ON OBJECT::ops.AuditEvent TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::ops.PublicationBatch TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::ops.PublicationBatchItem TO zarya_runtime;
GRANT SELECT, INSERT ON OBJECT::media.Asset TO zarya_runtime;
GRANT UPDATE ON OBJECT::media.Asset TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE ON OBJECT::social.Comment TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::social.CommentRestriction TO zarya_runtime;
GRANT SELECT, INSERT, DELETE ON OBJECT::social.CommentVisibility TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.Resource TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.Snapshot TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.FaqItem TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.FaqContent TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.FaqOrderEntry TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.GameSummary TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.PressKit TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.PressKitPlatform TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.PressKitLink TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.PressKitMedia TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.PressKitArchive TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.PressKitArchiveEntry TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.CurrentPressKitArchive TO zarya_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON OBJECT::site.WorldMachineText TO zarya_runtime;
GRANT SELECT, UPDATE ON OBJECT::site.WorldMachineGeneration TO zarya_runtime;
GRANT SELECT, DELETE ON OBJECT::social.NewsReaction TO zarya_runtime;
GRANT EXECUTE ON OBJECT::social.usp_SetNewsReaction TO zarya_runtime;
GRANT EXECUTE ON OBJECT::content.usp_TrashMaterial TO zarya_runtime;
GRANT EXECUTE ON OBJECT::content.usp_RestoreMaterial TO zarya_runtime;

GRANT SELECT ON OBJECT::content.PublicationSchedule TO zarya_worker;
GRANT SELECT ON OBJECT::ops.Outbox TO zarya_worker;
GRANT EXECUTE ON OBJECT::rpt.usp_RefreshDailyOperationalSummary TO zarya_worker;

GRANT SELECT ON SCHEMA::rpt TO zarya_report_reader;

COMMIT TRANSACTION;
GO
