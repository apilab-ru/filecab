import { Locale, providerRating, type Snapshot, type Titles } from '@filecab/contracts';
import type { Prisma } from '../generated/prisma/client';

/** A Prisma client or transaction that can run the search normalization. */
type SearchDatabase = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * Normalizes search text with the database function `filecab_search_text`: lowercase, `unaccent`,
 * `ё` to `е`, and one space for each run of white space and non-ASCII punctuation. Use it for a search query. SQL queries can call the function directly.
 */
export async function normalizeSearchText(database: SearchDatabase, text: string): Promise<string> {
  const [row] = await database.$queryRaw<[{ value: string }]>`
    SELECT filecab_search_text(${text}) AS "value"`;

  return row.value;
}

/**
 * The length of a sort title. A longer title keeps its start, so that its index entry stays below
 * the B-tree limit of PostgreSQL. The sort migration uses the same length.
 */
const SORT_TITLE_LENGTH = 256;

/** The search text and the sort titles that the database computes for one catalog item. */
interface SearchColumns {
  searchText: string;
  titleEn: string | null;
  titleRu: string | null;
}

/**
 * Builds `searchText` of a catalog item from its titles and other names, and the displayed
 * English and Russian titles. The titles are read as jsonb, so the key order is the order that
 * clients read.
 */
async function searchColumnsFor(
  database: SearchDatabase,
  titles: Titles,
  names: string[],
): Promise<SearchColumns> {
  const json = JSON.stringify(titles);
  const [row] = await database.$queryRaw<[SearchColumns]>`
    SELECT
      filecab_search_names(${names}::text[]) AS "searchText",
      left(filecab_catalog_title(${json}::jsonb, ${Locale.En}), ${SORT_TITLE_LENGTH}::int) AS "titleEn",
      left(filecab_catalog_title(${json}::jsonb, ${Locale.Ru}), ${SORT_TITLE_LENGTH}::int) AS "titleRu"`;

  return row;
}

/**
 * Builds the `CatalogItem` fields of a snapshot: the snapshot, the other names, the search
 * columns and the sort columns. Every write of a snapshot must use it, so that one statement writes them all.
 */
export async function catalogItemData(
  database: SearchDatabase,
  snapshot: Snapshot,
  alternativeTitles: string[],
) {
  const rating = providerRating(snapshot);

  return {
    snapshot: JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue,
    alternativeTitles,
    year: snapshot.year,
    format: snapshot.format,
    genreKeys: snapshot.genres,
    providerRating: rating > 0 ? rating : null,
    ...(await searchColumnsFor(database, snapshot.titles, [
      ...Object.values(snapshot.titles),
      ...alternativeTitles,
    ])),
  };
}
