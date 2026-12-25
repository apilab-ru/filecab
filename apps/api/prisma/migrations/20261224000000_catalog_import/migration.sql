-- TMDB provider, partial catalog import, posters and local search.
-- See specs/catalog-spec.md and specs/catalog-posters.md.

-- Both extensions are trusted: the database owner can create them.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- The single normalization of search text: the API, the queries and this backfill use it, so
-- they always agree. See specs/catalog-spec.md#local-search.
CREATE FUNCTION "filecab_search_text"("value" text) RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE
AS $$ SELECT replace(lower(unaccent("value")), 'ё', 'е') $$;

-- Builds "CatalogItem"."searchText": each normalized name once, one on each line.
CREATE FUNCTION "filecab_search_names"("names" text[]) RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE
AS $$
  SELECT COALESCE(string_agg(DISTINCT "name", E'\n' ORDER BY "name"), '')
  FROM (SELECT filecab_search_text(btrim("raw")) AS "name" FROM unnest("names") AS "raw") AS "normalized"
  WHERE "name" <> ''
$$;

-- AlterTable
ALTER TABLE "CatalogItem" ADD COLUMN     "fetchedAt" TIMESTAMPTZ(3),
ADD COLUMN     "format" TEXT,
ADD COLUMN     "genreKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "popularity" DOUBLE PRECISION,
ADD COLUMN     "posterCheckedAt" TIMESTAMPTZ(3),
ADD COLUMN     "searchText" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "upstreamMissing" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "year" INTEGER;

-- CreateTable
CREATE TABLE "CatalogPoster" (
    "catalogId" UUID NOT NULL,
    "state" TEXT NOT NULL,
    "claimedUntil" TIMESTAMPTZ(3),
    "byteSize" INTEGER NOT NULL DEFAULT 0,
    "contentType" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "origin" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAccessedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogPoster_pkey" PRIMARY KEY ("catalogId")
);

-- CreateTable
CREATE TABLE "CatalogImportJob" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "phase" TEXT,
    "cursor" TEXT,
    "progress" JSONB NOT NULL DEFAULT '{}',
    "counts" JSONB NOT NULL DEFAULT '{}',
    "entries" INTEGER NOT NULL DEFAULT 0,
    "pauses" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "runAfter" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CatalogImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogImportEntry" (
    "source" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "popularity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "year" INTEGER,
    "state" TEXT NOT NULL,
    "newRelease" BOOLEAN NOT NULL DEFAULT false,
    "fetchedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogImportEntry_pkey" PRIMARY KEY ("source","externalId")
);

-- CreateTable
CREATE TABLE "CatalogEnrichmentJob" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "cursor" UUID,
    "counts" JSONB NOT NULL DEFAULT '{}',
    "entries" INTEGER NOT NULL DEFAULT 0,
    "pauses" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "runAfter" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CatalogEnrichmentJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogScheduledRun" (
    "job" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CatalogScheduledRun_pkey" PRIMARY KEY ("job","date")
);

-- CreateTable
CREATE TABLE "CatalogSyncState" (
    "key" TEXT NOT NULL,
    "lastRunAt" TIMESTAMPTZ(3),
    "data" JSONB NOT NULL DEFAULT '{}',
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CatalogSyncState_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ProviderPause" (
    "provider" TEXT NOT NULL,
    "pausedUntil" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProviderPause_pkey" PRIMARY KEY ("provider")
);

-- CreateTable
CREATE TABLE "KinopoiskDayBudget" (
    "resetAt" TIMESTAMPTZ(3) NOT NULL,
    "requestsLimit" INTEGER NOT NULL,
    "requestsUsed" INTEGER NOT NULL DEFAULT 0,
    "posterRequests" INTEGER NOT NULL DEFAULT 0,
    "exhausted" BOOLEAN NOT NULL DEFAULT false,
    "tokenReadAt" TIMESTAMPTZ(3),

    CONSTRAINT "KinopoiskDayBudget_pkey" PRIMARY KEY ("resetAt")
);

-- CreateIndex
CREATE INDEX "CatalogPoster_pinned_lastAccessedAt_idx" ON "CatalogPoster"("pinned", "lastAccessedAt");

-- CreateIndex
CREATE INDEX "CatalogPoster_state_claimedUntil_idx" ON "CatalogPoster"("state", "claimedUntil");

-- CreateIndex
CREATE INDEX "CatalogImportJob_state_runAfter_idx" ON "CatalogImportJob"("state", "runAfter");

-- CreateIndex
CREATE INDEX "CatalogImportJob_provider_createdAt_idx" ON "CatalogImportJob"("provider", "createdAt");

-- CreateIndex
CREATE INDEX "CatalogImportEntry_source_state_category_popularity_idx" ON "CatalogImportEntry"("source", "state", "category", "popularity" DESC);

-- CreateIndex
CREATE INDEX "CatalogEnrichmentJob_state_runAfter_idx" ON "CatalogEnrichmentJob"("state", "runAfter");

-- CreateIndex
CREATE INDEX "CatalogEnrichmentJob_provider_createdAt_idx" ON "CatalogEnrichmentJob"("provider", "createdAt");

-- CreateIndex
CREATE INDEX "CatalogScheduledRun_job_startedAt_idx" ON "CatalogScheduledRun"("job", "startedAt");

-- CreateIndex
CREATE INDEX "CatalogItem_category_popularity_id_idx" ON "CatalogItem"("category", "popularity" DESC NULLS LAST, "id");

-- CreateIndex
CREATE INDEX "CatalogItem_searchText_idx" ON "CatalogItem" USING GIN ("searchText" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "CatalogItem_fetchedAt_idx" ON "CatalogItem"("fetchedAt");

-- AddForeignKey
ALTER TABLE "CatalogPoster" ADD CONSTRAINT "CatalogPoster_catalogId_fkey" FOREIGN KEY ("catalogId") REFERENCES "CatalogItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One active import and one active enrichment job for each provider.
CREATE UNIQUE INDEX "CatalogImportJob_active_provider_key"
  ON "CatalogImportJob" ("provider") WHERE "state" IN ('queued', 'running');
CREATE UNIQUE INDEX "CatalogEnrichmentJob_active_provider_key"
  ON "CatalogEnrichmentJob" ("provider") WHERE "state" IN ('queued', 'running');

-- Snapshots get the Russian poster link and the description sources. A link on the TMDB image
-- origin does not work in Russia. The local entry migration applies the same rule.
UPDATE "CatalogItem"
SET "snapshot" = "snapshot" || jsonb_build_object(
  'posterUrlRu',
  CASE WHEN "snapshot" ->> 'posterUrl' LIKE 'https://image.tmdb.org/%' THEN NULL
       ELSE "snapshot" -> 'posterUrl' END,
  'descriptionSources', NULL
)
WHERE NOT "snapshot" ? 'posterUrlRu';

UPDATE "LibraryEntry"
SET "document" = jsonb_set("document", '{snapshot}', "document" -> 'snapshot' || jsonb_build_object(
  'posterUrlRu',
  CASE WHEN "document" -> 'snapshot' ->> 'posterUrl' LIKE 'https://image.tmdb.org/%' THEN NULL
       ELSE "document" -> 'snapshot' -> 'posterUrl' END,
  'descriptionSources', NULL
))
WHERE jsonb_typeof("document" -> 'snapshot') = 'object'
  AND NOT "document" -> 'snapshot' ? 'posterUrlRu';

UPDATE "EntryChange"
SET "document" = jsonb_set("document", '{snapshot}', "document" -> 'snapshot' || jsonb_build_object(
  'posterUrlRu',
  CASE WHEN "document" -> 'snapshot' ->> 'posterUrl' LIKE 'https://image.tmdb.org/%' THEN NULL
       ELSE "document" -> 'snapshot' -> 'posterUrl' END,
  'descriptionSources', NULL
))
WHERE jsonb_typeof("document" -> 'snapshot') = 'object'
  AND NOT "document" -> 'snapshot' ? 'posterUrlRu';

-- Search columns of existing items.
UPDATE "CatalogItem"
SET "year" = CASE WHEN jsonb_typeof("snapshot" -> 'year') = 'number'
                  THEN ("snapshot" ->> 'year')::integer END,
    "format" = "snapshot" ->> 'format',
    "genreKeys" = ARRAY(
      SELECT jsonb_array_elements_text(
        CASE WHEN jsonb_typeof("snapshot" -> 'genres') = 'array'
             THEN "snapshot" -> 'genres' ELSE '[]'::jsonb END)
    ),
    "searchText" = filecab_search_names(ARRAY(
      SELECT "title"."value" FROM jsonb_each_text(
        CASE WHEN jsonb_typeof("snapshot" -> 'titles') = 'object'
             THEN "snapshot" -> 'titles' ELSE '{}'::jsonb END) AS "title"
    ) || "alternativeTitles");
