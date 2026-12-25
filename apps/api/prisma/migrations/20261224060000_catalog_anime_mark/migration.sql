-- A Kinopoisk match of type `anime` marks a TMDB title. The local search leaves it out.
ALTER TABLE "CatalogItem" ADD COLUMN "isAnime" BOOLEAN NOT NULL DEFAULT false;

-- The local search reads only titles without the mark, so its index has the same condition.
DROP INDEX "CatalogItem_category_popularity_id_idx";

CREATE INDEX "CatalogItem_category_popularity_id_idx" ON "CatalogItem" (
  "category", "popularity" DESC NULLS LAST, "id"
) WHERE NOT "isAnime";
