import {
  Category,
  LibrarySort,
  Locale,
  SortDirection,
  STATUS_ORDER,
  Status,
  libraryPageBounds,
  type PublicLibraryCount,
  type PublicLibraryPage,
} from '@filecab/contracts';
import { Prisma } from '../generated/prisma/client';
import { readEntries } from './entry-storage';
import { publicEntry } from './public-library';
import type {
  PublicLibraryCountQueryDto,
  PublicLibraryPageQueryDto,
} from './public-library-page.dto';

const SNAPSHOT = Prisma.sql`COALESCE(e."document" -> 'snapshot', c."snapshot")`;
const GENRES = Prisma.sql`(${SNAPSHOT} -> 'genres')`;
const STATUS = Prisma.sql`(e."document" ->> 'status')`;
const RATING = Prisma.sql`NULLIF((e."document" ->> 'rating')::int, 0)`;
const YEAR = Prisma.sql`(${SNAPSHOT} ->> 'year')::int`;
const ENTRIES = Prisma.sql`FROM "LibraryEntry" e LEFT JOIN "CatalogItem" c ON c."id" = e."catalogId"`;
const COLLATIONS = {
  [Locale.En]: Prisma.sql`"filecab_title_en"`,
  [Locale.Ru]: Prisma.sql`"filecab_title_ru"`,
};

// PostgreSQL regular expressions have no Script=Latin property. These are its Unicode ranges.
const LATIN =
  '[A-Za-zªºÀ-ÖØ-öø-ʸˠ-ˤᴀ-ᴥᴬ-ᵜᵢ-ᵥᵫ-ᵷᵹ-ᶾḀ-ỿⁱⁿₐ-ₜK-ÅℲⅎⅠ-ↈⱠ-ⱿꜢ-ꞇꞋ-Ƛ꟱-ꟿꬰ-ꭚꭜ-ꭤꭦ-ꭩﬀ-ﬆＡ-Ｚａ-ｚ𐞀-𐞅𐞇-𐞰𐞲-𐞺𝼀-𝼞𝼥-𝼪]';
const TITLE_FALLBACK = {
  [Locale.En]: Prisma.sql`WHEN language ~ '(^|-)Latn(-|$)' THEN 2
    WHEN value COLLATE "C" ~ ${LATIN}
      AND regexp_replace(value COLLATE "C", ${LATIN}, '', 'g') COLLATE "und-x-icu" !~ '[[:alpha:]]' THEN 3`,
  [Locale.Ru]: Prisma.sql`WHEN language = 'en' THEN 2 WHEN language ~ '(^|-)Latn(-|$)' THEN 3`,
};

/** Selects the public display title in LANG-03 order, preserving the snapshot's key order. */
function titleOrder(locale: Locale): Prisma.Sql {
  return Prisma.sql`COALESCE(
    CASE WHEN btrim(e."document" ->> 'userTitle') <> '' THEN e."document" ->> 'userTitle' END,
    (SELECT NULLIF(value, '') FROM jsonb_each_text(${SNAPSHOT} -> 'titles')
      WITH ORDINALITY AS title(language, value, position)
      ORDER BY CASE WHEN language = ${locale} THEN 0
        WHEN language LIKE ${locale + '-%'} THEN 1
        ${TITLE_FALLBACK[locale]} ELSE 4 END, position LIMIT 1)
  ) COLLATE ${COLLATIONS[locale]}`;
}

const SORT_VALUES = {
  [LibrarySort.Added]: Prisma.sql`e."document" ->> 'createdAt'`,
  [LibrarySort.Updated]: Prisma.sql`e."document" ->> 'updatedAt'`,
  [LibrarySort.Year]: YEAR,
  [LibrarySort.Rating]: RATING,
  [LibrarySort.Episodes]: Prisma.sql`(${SNAPSHOT} ->> 'episodeCount')::int`,
  [LibrarySort.Status]: Prisma.sql`array_position(ARRAY[${Prisma.join([...STATUS_ORDER])}]::text[], ${STATUS})`,
};

/** Restricts every result and aggregate to visible entries of one owner. */
function sharedEntries(ownerId: string): Prisma.Sql {
  return Prisma.sql`e."ownerId" = ${ownerId}::uuid AND NOT e."deleted" AND ${STATUS} IS DISTINCT FROM ${Status.Hide}`;
}

/** Builds the same parameterized predicate for the page and the draft count. */
function matches(category: Prisma.Sql, query: PublicLibraryCountQueryDto): Prisma.Sql {
  const conditions = [category];

  if (query.q) {
    const search = query.q.toLowerCase();
    conditions.push(Prisma.sql`(
      strpos(lower((e."document" ->> 'userTitle') COLLATE "und-x-icu"), ${search}) > 0
      OR EXISTS (SELECT 1 FROM jsonb_each_text(${SNAPSHOT} -> 'titles') AS title
        WHERE strpos(lower(title.value COLLATE "und-x-icu"), ${search}) > 0)
    )`);
  }

  if (query.status.length) conditions.push(Prisma.sql`${STATUS} IN (${Prisma.join(query.status)})`);

  if (query.excludeStatus.length)
    conditions.push(
      Prisma.sql`(${STATUS} IS NULL OR ${STATUS} NOT IN (${Prisma.join(query.excludeStatus)}))`,
    );

  if (query.genre.length)
    conditions.push(Prisma.sql`${GENRES} ?& ARRAY[${Prisma.join(query.genre)}]::text[]`);

  if (query.excludeGenre.length)
    conditions.push(
      Prisma.sql`NOT COALESCE(${GENRES} ?| ARRAY[${Prisma.join(query.excludeGenre)}]::text[], false)`,
    );

  if (query.ratingFrom !== undefined) conditions.push(Prisma.sql`${RATING} >= ${query.ratingFrom}`);

  if (query.ratingTo !== undefined) conditions.push(Prisma.sql`${RATING} <= ${query.ratingTo}`);

  if (query.yearFrom !== undefined) conditions.push(Prisma.sql`${YEAR} >= ${query.yearFrom}`);

  if (query.yearTo !== undefined) conditions.push(Prisma.sql`${YEAR} <= ${query.yearTo}`);

  return Prisma.join(conditions, ' AND ');
}

/** Counts matches without transferring any documents or sorting the category. */
async function matchCount(
  database: Prisma.TransactionClient,
  predicate: Prisma.Sql,
): Promise<number> {
  const [row] = await database.$queryRaw<{ total: number }[]>`
    SELECT count(*)::int AS total ${ENTRIES} WHERE ${predicate}`;

  return row!.total;
}

/** Reads aggregates and only the requested page from the owner's transaction. */
export async function readPublicLibraryPage(
  database: Prisma.TransactionClient,
  ownerId: string,
  username: string,
  query: PublicLibraryPageQueryDto,
): Promise<PublicLibraryPage> {
  const shared = sharedEntries(ownerId);
  const category = Prisma.sql`${shared} AND e."document" ->> 'category' = ${query.category}`;
  const predicate = matches(category, query);
  const total = await matchCount(database, predicate);
  const { page, pages, start } = libraryPageBounds(total, query.page, query.size);
  const sort =
    query.sort === LibrarySort.Title ? titleOrder(query.locale) : SORT_VALUES[query.sort];
  const order = query.order === SortDirection.Asc ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  const rows = await database.$queryRaw<{ document: unknown }[]>`
    SELECT e."document" ${ENTRIES} WHERE ${predicate}
    ORDER BY ${sort} ${order} NULLS LAST, e."id"
    LIMIT ${query.size} OFFSET ${start}`;
  const entries = await readEntries(
    database,
    rows.map((row) => row.document),
  );
  const counted = await database.$queryRaw<{ category: Category; total: number }[]>`
    SELECT e."document" ->> 'category' AS category, count(*)::int AS total
    FROM "LibraryEntry" e WHERE ${shared} GROUP BY 1`;
  const counts = { [Category.Anime]: 0, [Category.Films]: 0, [Category.Tv]: 0 };

  for (const row of counted) counts[row.category] = row.total;

  const genres = await database.$queryRaw<{ genre: string }[]>`
    SELECT DISTINCT genre ${ENTRIES}
    CROSS JOIN LATERAL jsonb_array_elements_text(${GENRES}) AS item(genre)
    WHERE ${category} ORDER BY genre`;

  return {
    schemaVersion: 1,
    username,
    entries: entries.map(publicEntry),
    page,
    size: query.size,
    total,
    pages,
    counts,
    genres: genres.map((row) => row.genre),
  };
}

/** Returns only the number of matches for the filter panel. */
export async function countPublicLibrary(
  database: Prisma.TransactionClient,
  ownerId: string,
  query: PublicLibraryCountQueryDto,
): Promise<PublicLibraryCount> {
  const category = Prisma.sql`${sharedEntries(ownerId)} AND e."document" ->> 'category' = ${query.category}`;

  return { schemaVersion: 1, total: await matchCount(database, matches(category, query)) };
}
