-- Titles and descriptions become language maps (7 December 2026). See specs/domain-contract.md.
--   titles:       [{ text, language, provenance }]  ->  { "en": "...", "ja-Latn": "..." }
--   descriptions: [{ text, language, provenance }]  ->  { "ru": "...", "en": "..." }
-- The separate originalTitle joins the title map after the other titles and is removed.
-- These functions mirror titlesFrom and descriptionsFrom in packages/contracts/src/domain/rules.ts.

-- Trims all leading and trailing white space, like String.prototype.trim.
CREATE FUNCTION pg_temp.trimmed(body text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT regexp_replace(COALESCE(body, ''), '^\s+|\s+$', '', 'g')
$$;

-- The locale of a text without a language: Cyrillic is ru, Latin is en, other scripts are null.
CREATE FUNCTION pg_temp.script_locale(body text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN body ~ '[Ѐ-ԯ]' THEN 'ru'
        WHEN body ~ '[A-Za-zÀ-ÖØ-öø-ɏḀ-ỿ]' THEN 'en'
    END
$$;

-- The title key of a language tag: ja-Latn for JA-LATN, ja for jp. Tags that are not languages
-- are null. The unknown tag und uses the script of the text.
CREATE FUNCTION pg_temp.title_key(tag text, body text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    parts text[];
    result text;
BEGIN
    tag := lower(pg_temp.trimmed(tag));

    IF tag = 'und' THEN
        RETURN pg_temp.script_locale(body);
    END IF;

    IF tag !~ '^[a-z]{2,3}(-[a-z]{4})?(-[a-z]{2})?$' THEN
        RETURN NULL;
    END IF;

    parts := string_to_array(tag, '-');

    IF parts[1] = 'jp' THEN
        parts[1] := 'ja';
    END IF;

    IF parts[1] = 'und' THEN
        RETURN NULL;
    END IF;

    result := parts[1];

    FOR position IN 2..array_length(parts, 1) LOOP
        IF length(parts[position]) = 4 THEN
            result := result || '-' || initcap(parts[position]);
        ELSE
            result := result || '-' || upper(parts[position]);
        END IF;
    END LOOP;

    RETURN result;
END
$$;

-- The description key of a language tag: ru or en. An unknown tag uses the script of the text.
CREATE FUNCTION pg_temp.description_key(tag text, body text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN split_part(lower(pg_temp.trimmed(tag)), '-', 1) IN ('ru', 'en')
            THEN split_part(lower(pg_temp.trimmed(tag)), '-', 1)
        WHEN split_part(lower(pg_temp.trimmed(tag)), '-', 1) IN ('', 'und')
            THEN pg_temp.script_locale(body)
    END
$$;

-- Tells whether a value is a list of text objects of the earlier format.
CREATE FUNCTION pg_temp.is_text_list(value jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
    SELECT jsonb_typeof(value) = 'array'
        AND NOT EXISTS (
            SELECT 1
            FROM jsonb_array_elements(value) AS item
            WHERE jsonb_typeof(item) <> 'object' OR NOT item ? 'text'
        )
$$;

-- Builds a language map from text objects. The first text of each key stays.
CREATE FUNCTION pg_temp.text_map(items jsonb, descriptions boolean) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT COALESCE(jsonb_object_agg(keyed.key, keyed.body), '{}'::jsonb)
    FROM (
        SELECT DISTINCT ON (key) key, body
        FROM (
            SELECT
                CASE
                    WHEN descriptions
                        THEN pg_temp.description_key(item->>'language', pg_temp.trimmed(item->>'text'))
                    ELSE pg_temp.title_key(item->>'language', pg_temp.trimmed(item->>'text'))
                END AS key,
                pg_temp.trimmed(item->>'text') AS body,
                position
            FROM jsonb_array_elements(items) WITH ORDINALITY AS list(item, position)
        ) AS candidate
        WHERE key IS NOT NULL AND body <> ''
        ORDER BY key, position
    ) AS keyed
$$;

-- Converts every title and description list in a JSON value to a language map.
CREATE FUNCTION pg_temp.language_maps(value jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    result jsonb;
    field text;
    item jsonb;
BEGIN
    IF jsonb_typeof(value) = 'array' THEN
        SELECT COALESCE(jsonb_agg(pg_temp.language_maps(element) ORDER BY position), '[]'::jsonb)
        INTO result
        FROM jsonb_array_elements(value) WITH ORDINALITY AS list(element, position);

        RETURN result;
    END IF;

    IF jsonb_typeof(value) IS DISTINCT FROM 'object' THEN
        RETURN value;
    END IF;

    result := '{}'::jsonb;

    FOR field, item IN SELECT * FROM jsonb_each(value) LOOP
        result := result || jsonb_build_object(field, pg_temp.language_maps(item));
    END LOOP;

    IF pg_temp.is_text_list(result->'titles') THEN
        result := (result - 'originalTitle') || jsonb_build_object(
            'titles',
            pg_temp.text_map(
                (result->'titles') || CASE
                    WHEN jsonb_typeof(result->'originalTitle') = 'object'
                        THEN jsonb_build_array(result->'originalTitle')
                    ELSE '[]'::jsonb
                END,
                false
            )
        );
    END IF;

    IF pg_temp.is_text_list(result->'descriptions') THEN
        result := result || jsonb_build_object('descriptions', pg_temp.text_map(result->'descriptions', true));
    END IF;

    RETURN result;
END
$$;

UPDATE "CatalogItem"
SET "snapshot" = pg_temp.language_maps("snapshot")
WHERE "snapshot"::text LIKE '%"titles": [%' OR "snapshot"::text LIKE '%"descriptions": [%';

-- Library entries and their history only change format. Their version does not change, so that
-- devices do not download all entries again. Devices convert their own copies in the same way.
UPDATE "LibraryEntry"
SET "document" = pg_temp.language_maps("document")
WHERE "document"::text LIKE '%"titles": [%' OR "document"::text LIKE '%"descriptions": [%';

UPDATE "EntryChange"
SET "document" = pg_temp.language_maps("document")
WHERE "document"::text LIKE '%"titles": [%' OR "document"::text LIKE '%"descriptions": [%';

-- Import previews keep the provider records with their titles.
UPDATE "ListSyncJob"
SET "input" = pg_temp.language_maps("input")
WHERE "input"::text LIKE '%"titles": [%';

UPDATE "ListSyncJob"
SET "result" = pg_temp.language_maps("result")
WHERE "result"::text LIKE '%"titles": [%';

-- Cached search pages and metadata keep the earlier format. The next request reads the provider.
DELETE FROM "CatalogSearchCache";
DELETE FROM "CatalogMetadataCache";
