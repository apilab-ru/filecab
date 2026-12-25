-- Poster worker queues: titles whose Russia link is a stored file path, in popularity order.
-- The lookup takes titles without a check and titles with a check as separate ranges.
CREATE INDEX "CatalogItem_poster_lookup_idx" ON "CatalogItem" (
  (("posterCheckedAt" IS NOT NULL)::int), "popularity" DESC NULLS LAST, "id"
) WHERE "snapshot"->>'posterUrlRu' LIKE '/posters/%';

CREATE INDEX "CatalogItem_poster_download_idx" ON "CatalogItem" (
  "popularity" DESC NULLS LAST, "id"
) WHERE "snapshot"->>'posterUrlRu' LIKE '/posters/%';

-- Without these statistics the planner expects almost no row with a stored-path link, and then
-- it reads a whole index and sorts instead of reading it in popularity order.
CREATE STATISTICS "CatalogItem_posterUrlRu_statistics" ON (("snapshot"->>'posterUrlRu'))
FROM "CatalogItem";

CREATE STATISTICS "CatalogItem_posterUrl_statistics" ON (("snapshot"->>'posterUrl'))
FROM "CatalogItem";

ANALYZE "CatalogItem";

-- The store size is a sum over the stored files. An index-only scan can read it.
CREATE INDEX "CatalogPoster_stored_byteSize_idx" ON "CatalogPoster" ("byteSize")
WHERE "state" = 'stored';
