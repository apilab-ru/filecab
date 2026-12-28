-- Quick marking feature fields of catalog items. See specs/quick-marking.md#catalog-fields.
-- All are nullable or have a default. The catalog jobs fill them; this migration copies no data.
ALTER TABLE "CatalogItem" ADD COLUMN "tmdbVotes" INTEGER,
ADD COLUMN "kinopoiskVotes" INTEGER,
ADD COLUMN "kinopoiskVotesAt" TIMESTAMPTZ(3),
ADD COLUMN "shikimoriViewers" INTEGER,
ADD COLUMN "franchise" TEXT,
ADD COLUMN "prequelIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
ADD COLUMN "productionCountries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "releaseState" TEXT,
ADD COLUMN "isAdult" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "releaseDate" DATE,
ADD COLUMN "shikimoriKind" TEXT;

ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_releaseState_value"
  CHECK ("releaseState" IS NULL OR "releaseState" IN ('announced', 'airing', 'complete'));

-- A franchise key has its provider prefix, for example `shikimori:naruto`.
ALTER TABLE "CatalogItem" ADD CONSTRAINT "CatalogItem_franchise_format"
  CHECK ("franchise" IS NULL OR "franchise" ~ '^(shikimori|tmdb-collection):.{1,200}$');

-- Franchise members and the incomplete franchises. Most items have no key.
CREATE INDEX "CatalogItem_franchise_idx" ON "CatalogItem" ("franchise") WHERE "franchise" IS NOT NULL;

-- The one-time import of titles before 1980 does not count against the import limits.
ALTER TABLE "CatalogImportEntry" ADD COLUMN "outsideLimits" BOOLEAN NOT NULL DEFAULT false;

-- The Kinopoisk vote pass counts its requests in the poster share of the day.
ALTER TABLE "KinopoiskDayBudget" ADD COLUMN "voteRequests" INTEGER NOT NULL DEFAULT 0;

-- Base queue tiles of each queue build. No private data.
CREATE TABLE "MarkQueueItem" (
    "buildId" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "subjectKind" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "catalogId" UUID NOT NULL,
    "memberIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    "year" INTEGER,
    "genreKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "productionCountries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "releaseState" TEXT,
    "viewers" DOUBLE PRECISION NOT NULL,
    "predecessorIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],

    CONSTRAINT "MarkQueueItem_pkey" PRIMARY KEY ("buildId","category","rank"),
    CONSTRAINT "MarkQueueItem_subjectKind_value" CHECK ("subjectKind" IN ('title', 'franchise')),
    CONSTRAINT "MarkQueueItem_rank_positive" CHECK ("rank" > 0)
);

CREATE UNIQUE INDEX "MarkQueueItem_buildId_subjectKind_subjectId_key" ON "MarkQueueItem"("buildId", "subjectKind", "subjectId");

CREATE INDEX "MarkQueueItem_buildId_category_year_idx" ON "MarkQueueItem"("buildId", "category", "year");

-- One current private decision for each owner, subject kind and subject ID. Account deletion
-- removes them. A null decision is a clear. The row stays as a tombstone with its modification
-- time, so a stale retry of an older write cannot bring the decision back.
CREATE TABLE "MarkDecision" (
    "ownerId" UUID NOT NULL,
    "subjectKind" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "decision" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarkDecision_pkey" PRIMARY KEY ("ownerId","subjectKind","subjectId"),
    CONSTRAINT "MarkDecision_subjectKind_value" CHECK ("subjectKind" IN ('title', 'franchise')),
    CONSTRAINT "MarkDecision_decision_value" CHECK ("decision" IS NULL OR "decision" IN ('skipped', 'unsure')),
    -- A title is a catalog UUID. A franchise is a key with its provider prefix.
    CONSTRAINT "MarkDecision_subjectId_format" CHECK (
      ("subjectKind" = 'title'
        AND "subjectId" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
      OR ("subjectKind" = 'franchise'
        AND "subjectId" ~ '^(shikimori|tmdb-collection):.{1,200}$')
    )
);

-- The private lists show the newest decision first.
CREATE INDEX "MarkDecision_ownerId_decision_updatedAt_idx" ON "MarkDecision"("ownerId", "decision", "updatedAt" DESC);

ALTER TABLE "MarkDecision" ADD CONSTRAINT "MarkDecision_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Queue position of each owner for each filter combination. Account deletion removes them.
CREATE TABLE "MarkQueuePosition" (
    "ownerId" UUID NOT NULL,
    "filterKey" TEXT NOT NULL,
    "rank" INTEGER NOT NULL DEFAULT 0,
    "subjectKind" TEXT,
    "subjectId" TEXT,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarkQueuePosition_pkey" PRIMARY KEY ("ownerId","filterKey"),
    CONSTRAINT "MarkQueuePosition_rank_nonnegative" CHECK ("rank" >= 0)
);

ALTER TABLE "MarkQueuePosition" ADD CONSTRAINT "MarkQueuePosition_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Durable quick marking jobs. See specs/quick-marking.md#admin.
CREATE TABLE "QuickMarkingJob" (
    "id" UUID NOT NULL,
    "job" TEXT NOT NULL,
    "state" TEXT NOT NULL,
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

    CONSTRAINT "QuickMarkingJob_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "QuickMarkingJob_job_value" CHECK ("job" IN (
      'shikimori', 'queue-build', 'tmdb-votes', 'tmdb-details', 'tmdb-before-1980', 'kinopoisk-votes'
    )),
    CONSTRAINT "QuickMarkingJob_state_value"
      CHECK ("state" IN ('queued', 'running', 'succeeded', 'failed', 'cancelled'))
);

CREATE INDEX "QuickMarkingJob_state_runAfter_idx" ON "QuickMarkingJob"("state", "runAfter");

CREATE INDEX "QuickMarkingJob_job_createdAt_idx" ON "QuickMarkingJob"("job", "createdAt");

-- One queued or running job for each job value.
CREATE UNIQUE INDEX "QuickMarkingJob_active_job_key"
  ON "QuickMarkingJob" ("job") WHERE "state" IN ('queued', 'running');
