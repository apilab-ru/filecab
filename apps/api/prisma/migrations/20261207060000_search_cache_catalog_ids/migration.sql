-- A cached search page keeps the catalog IDs of its results instead of copies of the records
-- (7 December 2026). See specs/catalog-spec.md#search-cache. The cache refills from providers.
DELETE FROM "CatalogSearchCache";

ALTER TABLE "CatalogSearchCache"
    DROP COLUMN "response",
    ADD COLUMN "catalogIds" UUID[] NOT NULL,
    ADD COLUMN "hasMore" BOOLEAN NOT NULL,
    ADD COLUMN "total" INTEGER,
    ADD COLUMN "limitation" TEXT;
