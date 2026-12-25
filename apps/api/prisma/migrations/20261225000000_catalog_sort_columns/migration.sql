-- Selects the displayed catalog title of a locale in LANG-03 order, in the key order of the
-- snapshot. The sort columns of the local search and the public library title order use it.
-- PostgreSQL regular expressions have no Script=Latin property, so the ranges are its Unicode
-- ranges.
CREATE FUNCTION "filecab_catalog_title"("titles" jsonb, "locale" text) RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE
AS $$
  SELECT NULLIF("value", '')
  FROM jsonb_each_text(CASE WHEN jsonb_typeof("titles") = 'object' THEN "titles" END)
    WITH ORDINALITY AS "title"("language", "value", "position")
  ORDER BY CASE
    WHEN "language" = "locale" THEN 0
    WHEN "language" LIKE "locale" || '-%' THEN 1
    WHEN "locale" = 'ru' AND "language" = 'en' THEN 2
    WHEN "language" ~ '(^|-)Latn(-|$)' THEN CASE WHEN "locale" = 'en' THEN 2 ELSE 3 END
    WHEN "locale" = 'en'
      AND "value" COLLATE "C" ~ '[A-Za-zªºÀ-ÖØ-öø-ʸˠ-ˤᴀ-ᴥᴬ-ᵜᵢ-ᵥᵫ-ᵷᵹ-ᶾḀ-ỿⁱⁿₐ-ₜK-ÅℲⅎⅠ-ↈⱠ-ⱿꜢ-ꞇꞋ-Ƛ꟱-ꟿꬰ-ꭚꭜ-ꭤꭦ-ꭩﬀ-ﬆＡ-Ｚａ-ｚ𐞀-𐞅𐞇-𐞰𐞲-𐞺𝼀-𝼞𝼥-𝼪]'
      AND regexp_replace(
        "value" COLLATE "C",
        '[A-Za-zªºÀ-ÖØ-öø-ʸˠ-ˤᴀ-ᴥᴬ-ᵜᵢ-ᵥᵫ-ᵷᵹ-ᶾḀ-ỿⁱⁿₐ-ₜK-ÅℲⅎⅠ-ↈⱠ-ⱿꜢ-ꞇꞋ-Ƛ꟱-ꟿꬰ-ꭚꭜ-ꭤꭦ-ꭩﬀ-ﬆＡ-Ｚａ-ｚ𐞀-𐞅𐞇-𐞰𐞲-𐞺𝼀-𝼞𝼥-𝼪]',
        '',
        'g'
      ) COLLATE "und-x-icu" !~ '[[:alpha:]]' THEN 3
    ELSE 4
  END, "position"
  LIMIT 1
$$;

-- Sort columns of the local search. catalogItemData writes them with the snapshot.
-- See specs/catalog-spec.md#local-search.
ALTER TABLE "CatalogItem" ADD COLUMN "titleEn" TEXT,
ADD COLUMN "titleRu" TEXT,
ADD COLUMN "providerRating" DOUBLE PRECISION;

-- The sort titles keep the first 256 characters, so that an index entry stays below the B-tree
-- limit of PostgreSQL for each title.
-- The average provider rating on a 10-point scale, as the cards show it. No valid score gives null.
UPDATE "CatalogItem" SET
  "titleEn" = left(filecab_catalog_title("snapshot" -> 'titles', 'en'), 256),
  "titleRu" = left(filecab_catalog_title("snapshot" -> 'titles', 'ru'), 256),
  "providerRating" = (
    SELECT avg(("rating" ->> 'value')::float8 / ("rating" ->> 'scale')::float8 * 10)
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof("snapshot" -> 'providerRatings') = 'array'
        THEN "snapshot" -> 'providerRatings' ELSE '[]'::jsonb END
    ) AS "rating"
    WHERE CASE
      WHEN jsonb_typeof("rating" -> 'value') = 'number' AND jsonb_typeof("rating" -> 'scale') = 'number'
        THEN ("rating" ->> 'value')::float8 > 0
          AND ("rating" ->> 'scale')::float8 > 0
          AND ("rating" ->> 'value')::float8 <= ("rating" ->> 'scale')::float8
      ELSE false
    END
  );

-- One index for each sort order, in the same form as the popularity index. Both directions put
-- nulls last and break ties by ID ascending, so each direction needs its own index.
CREATE INDEX "CatalogItem_year_asc_idx" ON "CatalogItem" ("category", "year" ASC NULLS LAST, "id")
WHERE NOT "isAnime";

CREATE INDEX "CatalogItem_year_desc_idx" ON "CatalogItem" ("category", "year" DESC NULLS LAST, "id")
WHERE NOT "isAnime";

CREATE INDEX "CatalogItem_providerRating_asc_idx" ON "CatalogItem" (
  "category", "providerRating" ASC NULLS LAST, "id"
) WHERE NOT "isAnime";

CREATE INDEX "CatalogItem_providerRating_desc_idx" ON "CatalogItem" (
  "category", "providerRating" DESC NULLS LAST, "id"
) WHERE NOT "isAnime";

CREATE INDEX "CatalogItem_titleEn_asc_idx" ON "CatalogItem" (
  "category", "titleEn" COLLATE "filecab_title_en" ASC NULLS LAST, "id"
) WHERE NOT "isAnime";

CREATE INDEX "CatalogItem_titleEn_desc_idx" ON "CatalogItem" (
  "category", "titleEn" COLLATE "filecab_title_en" DESC NULLS LAST, "id"
) WHERE NOT "isAnime";

CREATE INDEX "CatalogItem_titleRu_asc_idx" ON "CatalogItem" (
  "category", "titleRu" COLLATE "filecab_title_ru" ASC NULLS LAST, "id"
) WHERE NOT "isAnime";

CREATE INDEX "CatalogItem_titleRu_desc_idx" ON "CatalogItem" (
  "category", "titleRu" COLLATE "filecab_title_ru" DESC NULLS LAST, "id"
) WHERE NOT "isAnime";
