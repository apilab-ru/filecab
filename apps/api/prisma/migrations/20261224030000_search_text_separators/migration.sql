-- Search words start after an ASCII separator only, because pg_trgm reads the complete index for
-- a wider class. So the search text replaces each run of white space and of non-ASCII punctuation
-- or symbols with one space. The class lists the characters, because `[:alnum:]` depends on the
-- locale. ASCII punctuation stays. See specs/catalog-spec.md#local-search.
--
-- The function never returns a newline, so the newline between names in "searchText" stays
-- different from a space inside a name.
CREATE OR REPLACE FUNCTION "filecab_search_text"("value" text) RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE
AS $$
  SELECT btrim(regexp_replace(
    replace(lower(unaccent("value")), 'ё', 'е'),
    '[\s'
      -- Latin-1 punctuation and signs, without letters and numbers.
      '\u00A0-\u00A9\u00AB-\u00B1\u00B4\u00B6-\u00B8\u00BB\u00BF\u00D7\u00F7'
      -- Hebrew, Arabic and Devanagari punctuation.
      '\u05BE\u05F3\u05F4\u060C\u061B\u061F\u06D4\u0964\u0965'
      -- General punctuation, currency, arrows, symbols and supplemental punctuation.
      '\u2000-\u206F\u20A0-\u20CF\u2190-\u245F\u2500-\u2775\u2794-\u2BFF\u2E00-\u2E7F'
      -- CJK punctuation, without the iteration and long vowel marks.
      '\u3000-\u3004\u3008-\u3020\u3030\u303D-\u303F\u30A0\u30FB'
      -- Vertical, small, fullwidth and halfwidth forms, and the byte order mark.
      '\uFE10-\uFE1F\uFE30-\uFE6F\uFEFF\uFF01-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65'
      '\uFFE0-\uFFEE'
      -- Emoji and pictographs.
      '\U0001F000-\U0001FAFF]+',
    ' ', 'g'))
$$;

-- Rebuild the search text of existing items from their names, as the earlier backfill does.
UPDATE "CatalogItem" AS item
SET "searchText" = rebuilt."searchText"
FROM (
  SELECT "id", filecab_search_names(ARRAY(
    SELECT "title"."value" FROM jsonb_each_text(
      CASE WHEN jsonb_typeof("snapshot" -> 'titles') = 'object'
           THEN "snapshot" -> 'titles' ELSE '{}'::jsonb END) AS "title"
  ) || "alternativeTitles") AS "searchText"
  FROM "CatalogItem"
) AS rebuilt
WHERE item."id" = rebuilt."id" AND item."searchText" <> rebuilt."searchText";
