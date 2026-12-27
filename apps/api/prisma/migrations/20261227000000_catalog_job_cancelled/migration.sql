-- An operator can stop a detail refresh job. A stopped job has the state `cancelled`.
ALTER TABLE "CatalogRefreshJob" DROP CONSTRAINT "CatalogRefreshJob_state_value";

ALTER TABLE "CatalogRefreshJob" ADD CONSTRAINT "CatalogRefreshJob_state_value"
  CHECK ("state" IN ('queued', 'running', 'succeeded', 'failed', 'cancelled'));
