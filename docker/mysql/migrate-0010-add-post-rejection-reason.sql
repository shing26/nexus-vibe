-- One-time migration for MySQL deployments created before the admin rejection
-- reason was stored (docs/plans/nexus-reject-reason-20261203.md): vibe_post
-- gains the last rejection's free-text reason, when it happened, and which
-- admin performed it. Fresh volumes get the columns via init.sql automatically;
-- existing volumes need this applied once:
--   docker compose exec -T db mysql -u root -p"$DB_PASSWORD" nexus_campus < docker/mysql/migrate-0010-add-post-rejection-reason.sql
ALTER TABLE `vibe_post`
  ADD COLUMN `reject_reason` varchar(500) DEFAULT NULL AFTER `review_attempts`,
  ADD COLUMN `rejected_at` datetime DEFAULT NULL AFTER `reject_reason`,
  ADD COLUMN `rejected_by` bigint DEFAULT NULL AFTER `rejected_at`;
