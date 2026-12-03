-- Rollback of migrate-0010-add-post-rejection-reason.sql. Lossy: the stored
-- reasons, rejection timestamps and operator ids are dropped with the columns;
-- post status and content are untouched. No historical reason was ever stored
-- before this migration, so nothing older can be rebuilt after a rollback.
-- Apply after backing up, per docs/runbook/restore.md "迁移回滚程序".
ALTER TABLE `vibe_post`
  DROP COLUMN `rejected_by`,
  DROP COLUMN `rejected_at`,
  DROP COLUMN `reject_reason`;
