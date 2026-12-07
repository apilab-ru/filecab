-- Provider references become { source, id } (7 December 2026). See specs/domain-contract.md.
--   { namespace, entity, id, granularity, provenance }  ->  { source, id }
-- TMDB keeps the kind in the ID: movie/603 or tv/1399. AniDB references are removed because
-- Smotret Anime gives one AniDB ID to different films and specials. Every reference now
-- identifies its catalog item.

-- The reference of the earlier format, or null for a removed AniDB reference.
CREATE FUNCTION pg_temp.source_reference(value jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN value->>'namespace' = 'anidb' THEN NULL
        WHEN value->>'namespace' = 'tmdb' THEN jsonb_build_object(
            'source', 'tmdb',
            'id', (value->>'entity') || '/' || (value->>'id')
        )
        ELSE jsonb_build_object('source', value->>'namespace', 'id', value->>'id')
    END
$$;

-- Tells whether a value is a reference of the earlier format.
CREATE FUNCTION pg_temp.is_old_reference(value jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
    SELECT jsonb_typeof(value) = 'object' AND value ? 'namespace' AND value ? 'entity' AND value ? 'id'
$$;

-- Converts every reference list and single list-sync reference in a JSON value.
CREATE FUNCTION pg_temp.source_references(value jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    result jsonb;
    field text;
    item jsonb;
BEGIN
    IF jsonb_typeof(value) = 'array' THEN
        SELECT COALESCE(jsonb_agg(pg_temp.source_references(element) ORDER BY position), '[]'::jsonb)
        INTO result
        FROM jsonb_array_elements(value) WITH ORDINALITY AS list(element, position);

        RETURN result;
    END IF;

    IF jsonb_typeof(value) IS DISTINCT FROM 'object' THEN
        RETURN value;
    END IF;

    result := '{}'::jsonb;

    FOR field, item IN SELECT * FROM jsonb_each(value) LOOP
        IF field = 'references' AND jsonb_typeof(item) = 'array' THEN
            SELECT COALESCE(
                jsonb_agg(
                    CASE
                        WHEN pg_temp.is_old_reference(element) THEN pg_temp.source_reference(element)
                        ELSE element
                    END
                    ORDER BY position
                ) FILTER (
                    WHERE NOT pg_temp.is_old_reference(element)
                        OR pg_temp.source_reference(element) IS NOT NULL
                ),
                '[]'::jsonb
            )
            INTO item
            FROM jsonb_array_elements(item) WITH ORDINALITY AS list(element, position);
        ELSIF field = 'reference' AND pg_temp.is_old_reference(item) THEN
            item := COALESCE(pg_temp.source_reference(item), 'null'::jsonb);
        ELSE
            item := pg_temp.source_references(item);
        END IF;

        result := result || jsonb_build_object(field, item);
    END LOOP;

    RETURN result;
END
$$;

UPDATE "CatalogItem"
SET "snapshot" = pg_temp.source_references("snapshot")
WHERE "snapshot"::text LIKE '%"namespace"%';

-- Library entries and their history only change format. Their version does not change, so that
-- devices do not download all entries again. Devices convert their own copies in the same way.
UPDATE "LibraryEntry"
SET "document" = pg_temp.source_references("document")
WHERE "document"::text LIKE '%"namespace"%';

UPDATE "EntryChange"
SET "document" = pg_temp.source_references("document")
WHERE "document"::text LIKE '%"namespace"%';

UPDATE "ListSyncJob"
SET "input" = pg_temp.source_references("input")
WHERE "input"::text LIKE '%"namespace"%';

UPDATE "ListSyncJob"
SET "result" = pg_temp.source_references("result")
WHERE "result"::text LIKE '%"namespace"%';

-- Catalog references: the source and the ID identify a catalog item.
DELETE FROM "CatalogReference" WHERE "namespace" = 'anidb';

UPDATE "CatalogReference"
SET "externalId" = "entity" || '/' || "externalId"
WHERE "namespace" = 'tmdb';

ALTER TABLE "CatalogReference" DROP CONSTRAINT "CatalogReference_pkey";
ALTER TABLE "CatalogReference" RENAME COLUMN "namespace" TO "source";
ALTER TABLE "CatalogReference" DROP COLUMN "entity";
ALTER TABLE "CatalogReference" DROP COLUMN "provenance";
ALTER TABLE "CatalogReference" ADD CONSTRAINT "CatalogReference_pkey" PRIMARY KEY ("source", "externalId");

-- References that were not verified now also identify their catalog item. When two catalog
-- items have the same reference, the item that has it already keeps it.
INSERT INTO "CatalogReference" ("source", "externalId", "catalogId")
SELECT DISTINCT ON (reference->>'source', reference->>'id')
    reference->>'source', reference->>'id', item."id"
FROM "CatalogItem" AS item, jsonb_array_elements(item."snapshot"->'references') AS reference
ORDER BY reference->>'source', reference->>'id', item."id"
ON CONFLICT DO NOTHING;

-- List synchronization mappings.
DROP INDEX "ListSyncItem_connectionId_namespace_entity_externalId_key";

UPDATE "ListSyncItem"
SET "externalId" = "entity" || '/' || "externalId"
WHERE "namespace" = 'tmdb';

ALTER TABLE "ListSyncItem" RENAME COLUMN "namespace" TO "source";
ALTER TABLE "ListSyncItem" DROP COLUMN "entity";

CREATE UNIQUE INDEX "ListSyncItem_connectionId_source_externalId_key" ON "ListSyncItem"("connectionId", "source", "externalId");
