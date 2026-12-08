-- An entry with a catalog link stores no snapshot (8 December 2026). Reads take the snapshot of
-- its CatalogItem. See specs/library-api.md#transactional-persistence.
ALTER TABLE "LibraryEntry" ADD COLUMN "catalogSnapshotHash" TEXT;

-- An entry whose stored snapshot equals its catalog snapshot keeps its version on the next
-- refresh. Any other linked entry gets a NULL hash, so the next refresh publishes it and
-- devices pull the catalog snapshot.
UPDATE "LibraryEntry" e
SET "catalogSnapshotHash" = md5(c."snapshot"::text)
FROM "CatalogItem" c
WHERE c."id" = e."catalogId"
  AND e."document" -> 'snapshot' = c."snapshot";

UPDATE "LibraryEntry"
SET "document" = "document" - 'snapshot'
WHERE "catalogId" IS NOT NULL;

UPDATE "EntryChange"
SET "document" = "document" - 'snapshot'
WHERE "document" ->> 'catalogId' IS NOT NULL;
