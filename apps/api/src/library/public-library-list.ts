import {
  Category,
  PublicLibrarySort,
  Status,
  type PosterLinks,
  type PublicLibraryList,
  type PublicLibrarySummary,
} from '@filecab/contracts';
import { Prisma, type PrismaClient } from '../generated/prisma/client';

/** The number of libraries on one page. */
const PAGE_SIZE = 24;

/** The maximum number of posters in one summary. */
const POSTER_LIMIT = 5;

/** Selects the entries "e" of the shared projection, as `publicEntries` does. */
const SHARED_ENTRY = Prisma.sql`NOT e."deleted" AND e."document" ->> 'status' IS DISTINCT FROM ${Status.Hide}`;

/** Puts the entry "e" that changed last first. */
const LATEST_ENTRY = Prisma.sql`(e."document" ->> 'updatedAt')::timestamptz DESC, e."id"`;

/** The database order of each sort. The username makes the order stable. */
const SORT_ORDERS: Record<PublicLibrarySort, Prisma.Sql> = {
  [PublicLibrarySort.Updated]: Prisma.sql`"updatedAt" DESC, "username" COLLATE "C"`,
  [PublicLibrarySort.Titles]: Prisma.sql`"total" DESC, "username" COLLATE "C"`,
  [PublicLibrarySort.Username]: Prisma.sql`"username" COLLATE "C"`,
};

/** Selects one page of the public libraries. */
interface PublicLibrariesQuery {
  query: string;
  sort: PublicLibrarySort;
  page: number;
}

/** One library as the list query returns it. */
interface SummaryRow {
  username: string;
  updatedAt: Date;
  anime: number;
  films: number;
  tv: number;
  posters: PosterLinks[];
  watching: PublicLibrarySummary['watching'];
}

/**
 * Reads one page of the public libraries. Every field comes only from the shared titles: active
 * and not hidden. See specs/library-api.md#public-libraries-list.
 */
export async function readPublicLibraries(
  database: PrismaClient,
  { query, sort, page }: PublicLibrariesQuery,
): Promise<PublicLibraryList> {
  const order = SORT_ORDERS[sort];
  // One more row than the page tells if a next page exists.
  const rows = await database.$queryRaw<SummaryRow[]>`
    WITH "libraries" AS (
      SELECT
        u."id",
        u."username",
        max((e."document" ->> 'updatedAt')::timestamptz) AS "updatedAt",
        count(*) AS "total",
        (count(*) FILTER (WHERE e."document" ->> 'category' = ${Category.Anime}))::int AS "anime",
        (count(*) FILTER (WHERE e."document" ->> 'category' = ${Category.Films}))::int AS "films",
        (count(*) FILTER (WHERE e."document" ->> 'category' = ${Category.Tv}))::int AS "tv"
      FROM "User" u
      JOIN "LibraryEntry" e ON e."ownerId" = u."id"
      WHERE u."username" IS NOT NULL
        AND strpos(u."username", ${query.trim().toLowerCase()}) > 0
        AND ${SHARED_ENTRY}
      GROUP BY u."id"
      ORDER BY ${order}
      LIMIT ${PAGE_SIZE + 1} OFFSET ${(page - 1) * PAGE_SIZE}
    )
    SELECT
      l."username",
      l."updatedAt",
      l."anime",
      l."films",
      l."tv",
      (
        SELECT COALESCE(
          jsonb_agg(
            jsonb_build_object('posterUrl', p."posterUrl", 'posterUrlRu', p."posterUrlRu")
            ORDER BY p."position"
          ),
          '[]'
        )
        FROM (
          SELECT
            s."snapshot" ->> 'posterUrl' AS "posterUrl",
            s."snapshot" ->> 'posterUrlRu' AS "posterUrlRu",
            row_number() OVER (ORDER BY ${LATEST_ENTRY}) AS "position"
          FROM "LibraryEntry" e
          LEFT JOIN "CatalogItem" c ON c."id" = e."catalogId"
          CROSS JOIN LATERAL (SELECT COALESCE(e."document" -> 'snapshot', c."snapshot")) AS s("snapshot")
          WHERE e."ownerId" = l."id"
            AND ${SHARED_ENTRY}
            AND COALESCE(s."snapshot" ->> 'posterUrl', s."snapshot" ->> 'posterUrlRu') IS NOT NULL
          ORDER BY "position"
          LIMIT ${POSTER_LIMIT}
        ) AS p
      ) AS "posters",
      (
        SELECT jsonb_build_object(
          'userTitle', e."document" ->> 'userTitle',
          'titles', COALESCE(e."document" -> 'snapshot' -> 'titles', c."snapshot" -> 'titles', '{}')
        )
        FROM "LibraryEntry" e
        LEFT JOIN "CatalogItem" c ON c."id" = e."catalogId"
        WHERE e."ownerId" = l."id"
          AND ${SHARED_ENTRY}
          AND e."document" ->> 'status' = ${Status.Process}
        ORDER BY ${LATEST_ENTRY}
        LIMIT 1
      ) AS "watching"
    FROM "libraries" l
    ORDER BY ${order}`;

  return {
    schemaVersion: 1,
    libraries: rows
      .slice(0, PAGE_SIZE)
      .map(({ username, updatedAt, anime, films, tv, posters, watching }) => ({
        username,
        updatedAt: updatedAt.toISOString(),
        counts: { [Category.Anime]: anime, [Category.Films]: films, [Category.Tv]: tv },
        posters,
        watching,
      })),
    page,
    hasMore: rows.length > PAGE_SIZE,
  };
}
