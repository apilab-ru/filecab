-- Other provider names of a catalog item (7 December 2026). See specs/catalog-spec.md#other-names.
-- The names are not in the snapshot. Provider reads fill the column.
ALTER TABLE "CatalogItem" ADD COLUMN "alternativeTitles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
