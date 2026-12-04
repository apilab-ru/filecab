-- Snapshots keep only genre keys, for example ["adventure", "comedy"] (6 December 2026).
-- Clients read genre labels from GET /api/v1/catalog/genres and map the keys.
-- A genre object becomes its key. A string stays. Order is kept and repeated keys are removed.
CREATE FUNCTION pg_temp.genre_keys(genres jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN jsonb_typeof(genres) IS DISTINCT FROM 'array' THEN genres
        ELSE COALESCE(
            (
                SELECT jsonb_agg(to_jsonb(keyed.key) ORDER BY keyed.position)
                FROM (
                    SELECT DISTINCT ON (key) key, position
                    FROM (
                        SELECT
                            genre.position,
                            CASE jsonb_typeof(genre.value)
                                WHEN 'string' THEN genre.value #>> '{}'
                                WHEN 'object' THEN genre.value->>'key'
                            END AS key
                        FROM jsonb_array_elements(genres) WITH ORDINALITY AS genre(value, position)
                    ) AS candidate
                    WHERE key IS NOT NULL AND key <> ''
                    ORDER BY key, position
                ) AS keyed
            ),
            '[]'::jsonb
        )
    END
$$;

UPDATE "CatalogItem"
SET "snapshot" = jsonb_set("snapshot", '{genres}', pg_temp.genre_keys("snapshot"->'genres'))
WHERE jsonb_typeof("snapshot"->'genres') = 'array';

-- Library entries and their history only change format. Their version does not change, so that
-- devices do not download all entries again. Devices convert their own copies in the same way.
UPDATE "LibraryEntry"
SET "document" = jsonb_set("document", '{snapshot,genres}', pg_temp.genre_keys("document"->'snapshot'->'genres'))
WHERE jsonb_typeof("document"->'snapshot'->'genres') = 'array';

UPDATE "EntryChange"
SET "document" = jsonb_set("document", '{snapshot,genres}', pg_temp.genre_keys("document"->'snapshot'->'genres'))
WHERE jsonb_typeof("document"->'snapshot'->'genres') = 'array';

-- Cached search pages and metadata keep genre objects. The next request reads the provider again.
DELETE FROM "CatalogSearchCache";
DELETE FROM "CatalogMetadataCache";
