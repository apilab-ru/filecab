import type { Snapshot } from '@filecab/contracts';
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

/** Builds `searchText` of a catalog item from its titles and other names. */
async function searchTextFor(database: SearchDatabase, names: string[]): Promise<string> {
  const [row] = await database.$queryRaw<[{ value: string }]>`
    SELECT filecab_search_names(${names}::text[]) AS "value"`;

  return row.value;
}

/**
 * Builds the `CatalogItem` fields of a snapshot: the snapshot, the other names and the search
 * columns. Every write of a snapshot must use it, so that one statement writes them all.
 */
export async function catalogItemData(
  database: SearchDatabase,
  snapshot: Snapshot,
  alternativeTitles: string[],
) {
  return {
    snapshot: JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue,
    alternativeTitles,
    year: snapshot.year,
    format: snapshot.format,
    genreKeys: snapshot.genres,
    searchText: await searchTextFor(database, [
      ...Object.values(snapshot.titles),
      ...alternativeTitles,
    ]),
  };
}
