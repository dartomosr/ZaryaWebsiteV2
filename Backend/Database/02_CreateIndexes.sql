-- Модуль 02_CreateIndexes.sql — индексы для выборок.
USE [ZaryaWebsite];
GO

SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;

BEGIN TRANSACTION;

CREATE UNIQUE INDEX UX_UserAccount_OneOwner
    ON [account].UserAccount(RoleCode) WHERE RoleCode = 'owner';
CREATE INDEX IX_UserAccount_Role
    ON [account].UserAccount(RoleCode, UserId) INCLUDE ([Status]);
CREATE INDEX IX_UserProfile_Avatar
    ON [account].UserProfile(AvatarMediaId) WHERE AvatarMediaId IS NOT NULL;
CREATE INDEX IX_WebSession_User
    ON [account].WebSession(UserId, RevokedAtUtc, ExpiresAtUtc);
CREATE INDEX IX_WebSession_Expiry
    ON [account].WebSession(ExpiresAtUtc);
CREATE INDEX IX_AccountOperation_Target
    ON [account].AccountOperation(TargetUserId, CreatedAtUtc DESC);
CREATE INDEX IX_AccountOperation_Requester
    ON [account].AccountOperation(RequestedByUserId, CreatedAtUtc DESC);
CREATE INDEX IX_AccountOperation_Verifier
    ON [account].AccountOperation(VerifiedByUserId, CreatedAtUtc DESC);
CREATE INDEX IX_OperationProof_Operation
    ON [account].OperationProof(OperationId);
CREATE INDEX IX_OperationProof_Expiry
    ON [account].OperationProof(ExpiresAtUtc);

CREATE INDEX IX_Asset_Creator
    ON media.Asset(CreatedByUserId, CreatedAtUtc DESC);

CREATE INDEX IX_Material_PublicFeed
    ON content.Material(Kind, [Status], FirstPublishedAtUtc DESC, PublicId) INCLUDE (CommentsEnabled);
CREATE INDEX IX_Material_Author
    ON content.Material(AuthorId, MaterialId);
CREATE INDEX IX_MaterialContent_Cover
    ON content.MaterialContent(CoverMediaId, Slot, MaterialId) WHERE CoverMediaId IS NOT NULL;
CREATE INDEX IX_InlineMedia_Asset
    ON content.InlineMedia(AssetId, Slot, MaterialId);
CREATE INDEX IX_UpdateSection_Type
    ON content.UpdateSection(SectionCode);
CREATE INDEX IX_PublicationSchedule_Due
    ON content.PublicationSchedule(NextAttemptAtUtc, MaterialId) INCLUDE (RunAtUtc, ExpectedEditVersion);
CREATE INDEX IX_PublicationSchedule_Requester
    ON content.PublicationSchedule(RequestedByUserId);
CREATE INDEX IX_Revision_Creator
    ON content.Revision(CreatedByUserId, CreatedAtUtc DESC);
CREATE INDEX IX_Revision_RestoredFrom
    ON content.Revision(MaterialId, RestoredFromNo) WHERE RestoredFromNo IS NOT NULL;
CREATE INDEX IX_RevisionMedia_Asset
    ON content.RevisionMedia(AssetId, MaterialId, RevisionNo) INCLUDE (UsageKind);

CREATE INDEX IX_Comment_Thread
    ON social.Comment(MaterialId, RootId, CreatedAtUtc, PublicId) INCLUDE (AuthorId, RemovedAtUtc);
CREATE INDEX IX_Comment_ReplyTo
    ON social.Comment(MaterialId, ReplyToCommentId) WHERE ReplyToCommentId IS NOT NULL;
CREATE INDEX IX_Comment_Author
    ON social.Comment(AuthorId, CreatedAtUtc DESC) WHERE AuthorId IS NOT NULL;
CREATE INDEX IX_CommentVisibility_Moderator
    ON social.CommentVisibility(HiddenById, HiddenAtUtc DESC);
CREATE INDEX IX_CommentRestriction_Moderator
    ON social.CommentRestriction(RestrictedById, RestrictedAtUtc DESC);
CREATE INDEX IX_NewsReaction_News_Type
    ON social.NewsReaction(NewsId, TypeCode);
CREATE INDEX IX_NewsReaction_User
    ON social.NewsReaction(UserId);
CREATE INDEX IX_NewsReaction_Type
    ON social.NewsReaction(TypeCode);

CREATE INDEX IX_FaqOrderEntry_Item
    ON site.FaqOrderEntry(FaqId, Slot, OrderResourceId);
CREATE INDEX IX_PressKitPlatform_Platform
    ON site.PressKitPlatform(PlatformId);
CREATE INDEX IX_PressKitMedia_Asset
    ON site.PressKitMedia(AssetId, Slot, ResourceId) INCLUDE (UsageKind, Position);
CREATE INDEX IX_PressKitArchiveEntry_Asset
    ON site.PressKitArchiveEntry(AssetId, ArchiveId);

CREATE INDEX IX_AuditEvent_Code_Date
    ON ops.AuditEvent(EventCode, CreatedAtUtc) INCLUDE (ActorUserId, Outcome, EntityPublicId);
CREATE INDEX IX_AuditEvent_Actor_Date
    ON ops.AuditEvent(ActorUserId, CreatedAtUtc DESC);
CREATE INDEX IX_Outbox_Operation
    ON ops.Outbox(OperationId);
CREATE INDEX IX_Outbox_Pending
    ON ops.Outbox(NextAttemptAtUtc, LeaseUntilUtc) INCLUDE (MessageKind, DeliveredAtUtc)
    WHERE DeliveredAtUtc IS NULL;
CREATE INDEX IX_PublicationBatch_Expiry
    ON ops.PublicationBatch(ExpiresAtUtc);
CREATE INDEX IX_PublicationBatchItem_Resource
    ON ops.PublicationBatchItem(ResourceId);

COMMIT TRANSACTION;
GO
