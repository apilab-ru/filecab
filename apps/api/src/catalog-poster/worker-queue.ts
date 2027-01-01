import { Category, TMDB_IMAGE_HOST } from '@filecab/contracts';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { IMAGE_PATH } from './poster-source';
import { LOOKUP_BATCH } from './worker-kinopoisk-client';

/** The `ProviderPause` names of titles whose download waits for a new try. */
export const WAIT_PREFIX = 'catalog-poster-wait:';

const TMDB_POSTER_PREFIX = `https://${TMDB_IMAGE_HOST}${IMAGE_PATH}`;

/**
 * Titles whose Russia link is a stored file path. The partial indexes of the queues have this
 * condition, so it stays a literal.
 */
const STORED_LINK = Prisma.sql`i."snapshot"->>'posterUrlRu' LIKE '/posters/%'`;

/** Titles whose Russia link is on a Kinopoisk image host. */
export const KINOPOISK_LINK = Prisma.sql`i."snapshot"->>'posterUrlRu'
  ~ '^https://([^/]+\\.svc\\.cdn\\.yandex\\.net|avatars\\.mds\\.yandex\\.net)/'`;

/** The catalog IDs that library entries link. It is a small set, read on its own. */
const LINKED_IDS = Prisma.sql`ARRAY(
  SELECT "catalogId" FROM "LibraryEntry" WHERE NOT "deleted" AND "catalogId" IS NOT NULL
)`;

const LINKED = Prisma.sql`i."id" = ANY(${LINKED_IDS})`;

const UNLINKED = Prisma.sql`NOT EXISTS (
  SELECT 1 FROM "LibraryEntry" e WHERE e."catalogId" = i."id" AND NOT e."deleted"
)`;

/** The order inside each group of titles. */
const POPULARITY = Prisma.sql`i."popularity" DESC NULLS LAST, i."id"`;

/**
 * The same order for the library group. No index gives it, so the database reads the few library
 * titles by their IDs and does not walk all titles in popularity order.
 */
const LINKED_POPULARITY = Prisma.sql`i."popularity" + 0 DESC NULLS LAST, i."id"`;

/** Tells whether a title had a check, as the lookup index stores it. */
const CHECKED = Prisma.sql`(i."posterCheckedAt" IS NOT NULL)::int`;

/** Joins `t."tmdbId"`, the TMDB number of a film or TV series `i`. Without one, no row. */
export const TMDB_NUMBER_JOIN = Prisma.sql`CROSS JOIN LATERAL (
  SELECT split_part(r."externalId", '/', 2)::bigint::float8 AS "tmdbId"
  FROM "CatalogReference" r
  WHERE r."catalogId" = i."id" AND r."source" = 'tmdb'
    AND r."externalId" ~ (CASE i."category"
      WHEN ${Category.Films} THEN '^movie' ELSE '^tv'
    END || '/[1-9][0-9]{0,8}$')
  ORDER BY r."externalId" LIMIT 1
) t`;

/** A title of a Kinopoisk lookup. */
export interface LookupTitle {
  catalogId: string;
  category: Category.Films | Category.Tv;
  tmdbId: number;
}

/** A title with a Kinopoisk link whose publication or file deletion did not finish. */
export interface UnfinishedLink {
  catalogId: string;
  /** True when the stored file still exists in the store. */
  hasFile: boolean;
}

/** A title that needs a download. */
export interface DownloadTitle {
  catalogId: string;
  posterUrl: string;
  /** True when a stored file from another TMDB image exists. */
  stale: boolean;
}

/** One part of a queue: its titles and their order. */
interface QueueGroup {
  where: Prisma.Sql;
  order: Prisma.Sql;
}

/** Reads the groups of a queue one after the other, until the limit is full. */
async function inOrder<T>(
  database: PrismaClient,
  groups: QueueGroup[],
  query: (group: QueueGroup, limit: number) => Prisma.Sql,
  limit: number,
): Promise<T[]> {
  const rows: T[] = [];

  for (const group of groups) {
    if (rows.length >= limit) break;

    rows.push(...(await database.$queryRaw<T[]>(query(group, limit - rows.length))));
  }

  return rows;
}

/**
 * Selects the titles of one lookup batch: one category, without a check since the start of the
 * budget day and without the anime mark. Library titles come first, then unlinked titles that
 * never had a check.
 */
export async function selectLookupTitles(
  database: PrismaClient,
  dayStart: string,
): Promise<LookupTitle[]> {
  const due = Prisma.sql`i."posterCheckedAt" < ${dayStart}::timestamptz`;
  const groups: QueueGroup[] = [
    {
      where: Prisma.sql`${LINKED} AND (i."posterCheckedAt" IS NULL OR ${due})`,
      order: LINKED_POPULARITY,
    },
    { where: Prisma.sql`${UNLINKED} AND ${CHECKED} = 0`, order: POPULARITY },
    { where: Prisma.sql`${UNLINKED} AND ${CHECKED} = 1 AND ${due}`, order: POPULARITY },
  ];
  const candidates = (category: Prisma.Sql) => (group: QueueGroup, limit: number) => Prisma.sql`
    SELECT i."id" AS "catalogId", i."category", t."tmdbId"
    FROM "CatalogItem" i
    ${TMDB_NUMBER_JOIN}
    WHERE ${STORED_LINK} AND NOT i."isAnime" AND ${group.where} AND ${category}
    ORDER BY ${group.order}
    LIMIT ${limit}`;
  const anyCategory = Prisma.sql`i."category" IN (${Category.Films}, ${Category.Tv})`;

  const [first] = await inOrder<LookupTitle>(database, groups, candidates(anyCategory), 1);

  if (!first) return [];

  return inOrder(
    database,
    groups,
    candidates(Prisma.sql`i."category" = ${first.category}`),
    LOOKUP_BATCH,
  );
}

/**
 * Selects titles without a stored file or with a stale file, library titles first. It skips
 * live claims and waiting titles. `staleOnly` leaves out new files, for a full store.
 */
export function selectDownloadTitles(
  database: PrismaClient,
  staleOnly: boolean,
  limit: number,
): Promise<DownloadTitle[]> {
  return inOrder(
    database,
    [
      { where: LINKED, order: LINKED_POPULARITY },
      { where: UNLINKED, order: POPULARITY },
    ],
    (group, rest) => Prisma.sql`
      SELECT i."id" AS "catalogId", i."snapshot"->>'posterUrl' AS "posterUrl",
        COALESCE(p."state" = 'stored', false) AS "stale"
      FROM "CatalogItem" i
      LEFT JOIN "CatalogPoster" p ON p."catalogId" = i."id"
      WHERE ${STORED_LINK} AND ${group.where}
        AND i."snapshot"->>'posterUrl' LIKE ${`${TMDB_POSTER_PREFIX}%`}
        AND (p."catalogId" IS NULL OR p."state" <> 'stored'
          OR p."sourceFile" IS DISTINCT FROM substring(i."snapshot"->>'posterUrl' from '[^/]+$'))
        AND (p."claimedUntil" IS NULL OR p."claimedUntil" <= clock_timestamp())
        AND (${!staleOnly} OR p."state" = 'stored')
        AND NOT EXISTS (
          SELECT 1 FROM "ProviderPause" w
          WHERE w."provider" = ${WAIT_PREFIX} || i."id"::text AND w."pausedUntil" > now()
        )
      ORDER BY ${group.order}
      LIMIT ${rest}`,
    limit,
  );
}

/**
 * Selects titles with a Kinopoisk link that still have a stored file or an outdated library
 * entry. A stopped process or a failed publication leaves them.
 */
export function selectUnfinishedLinks(database: PrismaClient): Promise<UnfinishedLink[]> {
  return database.$queryRaw<UnfinishedLink[]>`
    SELECT i."id" AS "catalogId", true AS "hasFile"
    FROM "CatalogPoster" p
    JOIN "CatalogItem" i ON i."id" = p."catalogId"
    WHERE p."state" = 'stored' AND ${KINOPOISK_LINK}
    UNION ALL
    SELECT DISTINCT i."id", false
    FROM "LibraryEntry" e
    JOIN "CatalogItem" i ON i."id" = e."catalogId"
    WHERE NOT e."deleted"
      AND e."catalogSnapshotHash" IS DISTINCT FROM md5(i."snapshot"::text)
      AND ${KINOPOISK_LINK}
      AND NOT EXISTS (
        SELECT 1 FROM "CatalogPoster" p WHERE p."catalogId" = i."id" AND p."state" = 'stored'
      )`;
}
