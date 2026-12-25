import type { CatalogRecord, Category, LocalCatalogSearchFilters } from '@filecab/contracts';
import { normalizeSearchText } from '../catalog/catalog-item-data';
import { Prisma, type PrismaClient } from '../generated/prisma/client';

/** The lowest similarity of a query word and a title word. It accepts one typo in six letters. */
const WORD_SIMILARITY = '0.4';

/** Shorter words have too few trigrams for a typo match, so they match only as a prefix. */
const MIN_SIMILARITY_WORD_LENGTH = 4;

/** Bounds the conditions of one query. Longer queries match with their first words. */
const MAX_WORDS = 16;

/**
 * The start of a word: the start of the text or an ASCII separator. `filecab_search_text` already
 * replaces other punctuation with a space. Do not use `\m`, a negated class or non-ASCII
 * characters here: pg_trgm then gets no trigrams from a word of one or two letters and reads the
 * complete index.
 */
const WORD_START = '(^|[\\n -/:-@[-`{-~])';

/** Separates words in normalized text. It has the same characters as `WORD_START`. */
const SEPARATORS = /[\n -/:-@[-`{-~]+/;

/** Selects one page of the local catalog. */
export interface LocalCatalogQuery {
  category: Category;
  query: string;
  filters: LocalCatalogSearchFilters;
  offset: number;
  limit: number;
}

/** Holds one page, at most one lookahead row after it, and the exact number of matches. */
export interface LocalCatalogRows {
  total: number;
  items: Pick<CatalogRecord, 'catalogId' | 'category' | 'granularity' | 'snapshot'>[];
}

/** Matches each word as a prefix or, for longer words, by trigram similarity. */
function wordConditions(words: string[]): Prisma.Sql[] {
  return words.map((word) => {
    const prefix = Prisma.sql`"searchText" ~ ${WORD_START + word}`;

    return word.length < MIN_SIMILARITY_WORD_LENGTH
      ? prefix
      : Prisma.sql`(${prefix} OR ${word} <<% "searchText")`;
  });
}

/**
 * Ranks a match, highest first: 4 for a complete name, 3 for the start of a name, 2 for word
 * prefixes, and the similarity (0 to 1) for a match with a typo.
 */
function matchRank(phrase: string, words: string[]): Prisma.Sql {
  const prefixes = words.map((word) => Prisma.sql`"searchText" ~ ${WORD_START + word}`);

  return Prisma.sql`CASE
    WHEN position(E'\n' || ${phrase} || E'\n' IN E'\n' || "searchText" || E'\n') > 0 THEN 4
    WHEN position(E'\n' || ${phrase} IN E'\n' || "searchText") > 0 THEN 3
    WHEN ${Prisma.join(prefixes, ' AND ')} THEN 2
    ELSE strict_word_similarity(${phrase}, "searchText")
  END::float8`;
}

/** Builds the conditions of the category and the filters. Titles with the anime mark never match. */
function filterConditions({ category, filters }: LocalCatalogQuery): Prisma.Sql[] {
  const { yearFrom, yearTo, format } = filters;

  return [
    Prisma.sql`"category" = ${category}`,
    Prisma.sql`NOT "isAnime"`,
    ...(yearFrom === undefined ? [] : [Prisma.sql`"year" >= ${yearFrom}::int`]),
    ...(yearTo === undefined ? [] : [Prisma.sql`"year" <= ${yearTo}::int`]),
    ...(format === undefined ? [] : [Prisma.sql`"format" = ${format}`]),
  ];
}

/**
 * Reads one page of the local catalog. A blank query lists all items. The order is match rank,
 * popularity with nulls last, then the catalog ID. See specs/catalog-spec.md#local-search.
 */
export async function findLocalCatalogItems(
  database: PrismaClient,
  input: LocalCatalogQuery,
): Promise<LocalCatalogRows> {
  const conditions = filterConditions(input);
  let rank = Prisma.sql`0::float8`;
  // A list without a match rank reads its page in the order of the index.
  let materialized = Prisma.sql`NOT MATERIALIZED`;

  if (input.query.trim()) {
    const text = await normalizeSearchText(database, input.query.normalize('NFC'));
    const words = [...new Set(text.split(SEPARATORS).filter(Boolean))].slice(0, MAX_WORDS);

    // Punctuation alone names no title.
    if (!words.length) return { total: 0, items: [] };

    conditions.push(...wordConditions(words));
    rank = matchRank(text, words);
    materialized = Prisma.sql`MATERIALIZED`;
  }

  // The threshold of the `<<%` operator is a setting, so the transaction limits its scope.
  const [, [row]] = await database.$transaction([
    database.$queryRaw`
      SELECT set_config('pg_trgm.strict_word_similarity_threshold', ${WORD_SIMILARITY}, true)`,
    database.$queryRaw<[LocalCatalogRows]>`
      WITH matched AS ${materialized} (
        SELECT "id", "popularity", ${rank} AS "rank"
        FROM "CatalogItem"
        WHERE ${Prisma.join(conditions, ' AND ')}
      ), page AS (
        SELECT "id", "popularity", "rank"
        FROM matched
        ORDER BY "rank" DESC, "popularity" DESC NULLS LAST, "id"
        LIMIT ${input.limit + 1}::bigint OFFSET ${input.offset}::bigint
      )
      SELECT
        (SELECT count(*) FROM matched)::int AS "total",
        COALESCE(
          jsonb_agg(
            jsonb_build_object(
              'catalogId', item."id",
              'category', item."category",
              'granularity', item."granularity",
              'snapshot', item."snapshot"
            )
            ORDER BY page."rank" DESC, page."popularity" DESC NULLS LAST, page."id"
          ),
          '[]'::jsonb
        ) AS "items"
      FROM page
      JOIN "CatalogItem" AS item ON item."id" = page."id"`,
  ]);

  return row;
}
