-- Changes genre labels from [{ text, language, provenance }] to { "ru": "...", "en": "..." } (5 December 2026).
-- A Russian or English tag keeps its language. An untagged or "und" label uses the script of its text:
-- Cyrillic is Russian and Latin is English. Other languages and scripts are dropped. Provenance is dropped.
-- A later label of the same language replaces an earlier one.
CREATE FUNCTION pg_temp.genre_labels(labels jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN jsonb_typeof(labels) IS DISTINCT FROM 'array' THEN COALESCE(labels, '{}'::jsonb)
        ELSE COALESCE(
            (
                SELECT jsonb_object_agg(tagged.language, tagged.text ORDER BY tagged.position)
                FROM (
                    SELECT
                        label.position,
                        btrim(label.value->>'text') AS text,
                        CASE
                            WHEN lower(split_part(COALESCE(label.value->>'language', ''), '-', 1)) IN ('ru', 'en')
                                THEN lower(split_part(label.value->>'language', '-', 1))
                            WHEN lower(split_part(COALESCE(label.value->>'language', ''), '-', 1)) NOT IN ('', 'und')
                                THEN NULL
                            WHEN label.value->>'text' ~ '[Ѐ-ԯ]' THEN 'ru'
                            WHEN label.value->>'text' ~ '[A-Za-zÀ-ɏ]' THEN 'en'
                        END AS language
                    FROM jsonb_array_elements(labels) WITH ORDINALITY AS label(value, position)
                    WHERE jsonb_typeof(label.value->'text') = 'string'
                ) AS tagged
                WHERE tagged.language IS NOT NULL AND tagged.text <> ''
            ),
            '{}'::jsonb
        )
    END
$$;

-- Converts the labels of each genre in a snapshot genre array.
CREATE FUNCTION pg_temp.snapshot_genres(genres jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN jsonb_typeof(genres) IS DISTINCT FROM 'array' OR jsonb_array_length(genres) = 0 THEN genres
        ELSE (
            SELECT jsonb_agg(
                jsonb_set(genre.value, '{labels}', pg_temp.genre_labels(genre.value->'labels'))
                ORDER BY genre.position
            )
            FROM jsonb_array_elements(genres) WITH ORDINALITY AS genre(value, position)
        )
    END
$$;

UPDATE "Genre" SET "labels" = pg_temp.genre_labels("labels");

-- Each genre has both labels. A genre without one label uses the text of the other label.
-- For example, "adult", "cgdct" and "food" had only English labels.
UPDATE "Genre"
SET "labels" = jsonb_build_object('ru', "labels"->>'en') || "labels"
WHERE "labels" ? 'en' AND NOT "labels" ? 'ru';

UPDATE "Genre"
SET "labels" = jsonb_build_object('en', "labels"->>'ru') || "labels"
WHERE "labels" ? 'ru' AND NOT "labels" ? 'en';

-- Completes Russian labels that the earlier genre list cut off.
UPDATE "Genre" AS genre
SET "labels" = genre."labels" || jsonb_build_object('ru', complete.label)
FROM (VALUES
    ('legacy-apilab-106', 'Организованная преступно', 'Организованная преступность'),
    ('legacy-apilab-108', 'Исполнительское искусств', 'Исполнительское искусство'),
    ('legacy-apilab-115', 'Изобразительное искусств', 'Изобразительное искусство')
) AS complete("key", cut, label)
WHERE genre."key" = complete."key" AND genre."labels"->>'ru' = complete.cut;

UPDATE "GenreMappingConflict" SET "labels" = pg_temp.genre_labels("labels");

-- Catalog snapshots copy genre labels, so take the current labels of each internal genre.
UPDATE "CatalogItem" AS item
SET "snapshot" = jsonb_set(
    item."snapshot",
    '{genres}',
    (
        SELECT jsonb_agg(
            CASE
                WHEN genre."id" IS NULL THEN snapshot_genre.value
                ELSE jsonb_set(snapshot_genre.value, '{labels}', genre."labels")
            END
            ORDER BY snapshot_genre.position
        )
        FROM jsonb_array_elements(pg_temp.snapshot_genres(item."snapshot"->'genres'))
            WITH ORDINALITY AS snapshot_genre(value, position)
        LEFT JOIN "Genre" AS genre ON genre."id"::text = snapshot_genre.value->>'genreId'
    )
)
WHERE jsonb_typeof(item."snapshot"->'genres') = 'array'
  AND jsonb_array_length(item."snapshot"->'genres') > 0;

-- Library entries and their history only change format. Their version does not change, so that
-- devices do not download all entries again. An entry gets the new labels of its catalog item
-- at the next entry sync.
UPDATE "LibraryEntry"
SET "document" = jsonb_set("document", '{snapshot,genres}', pg_temp.snapshot_genres("document"->'snapshot'->'genres'))
WHERE jsonb_typeof("document"->'snapshot'->'genres') = 'array'
  AND jsonb_array_length("document"->'snapshot'->'genres') > 0;

UPDATE "EntryChange"
SET "document" = jsonb_set("document", '{snapshot,genres}', pg_temp.snapshot_genres("document"->'snapshot'->'genres'))
WHERE jsonb_typeof("document"->'snapshot'->'genres') = 'array'
  AND jsonb_array_length("document"->'snapshot'->'genres') > 0;

-- Cached search pages and metadata keep the old labels. The next request reads the provider again.
DELETE FROM "CatalogSearchCache";
DELETE FROM "CatalogMetadataCache";
