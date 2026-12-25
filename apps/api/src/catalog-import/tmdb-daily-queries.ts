import { TMDB_PROVIDER, TMDB_KINDS } from '../catalog/tmdb.models';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { TmdbAgeStage, type TmdbAgePosition, type TmdbDueTitle } from './models/tmdb-import';
import { REFRESHED_REFERENCE } from './tmdb-import-queue';

/** A TMDB record can be 150 days old. The terms permit 6 months. */
const MAX_AGE_DAYS = 150;

/** The changes routes give at most this many days. */
const CHANGES_DAYS = 14;

/** `CatalogSyncState` key of the last changes run and of the changed IDs of the current run. */
export const CHANGES_STATE_KEY = 'tmdb-changes';

/** TMDB supplies only these categories, so no other item can get a TMDB read. */
const CATEGORIES = Object.keys(TMDB_KINDS);

/** The smallest UUID, before all catalog IDs. */
const FIRST_ID = '00000000-0000-0000-0000-000000000000';

/** The catalog IDs that active library entries link. */
const LINKED = Prisma.sql`
  SELECT e."catalogId" FROM "LibraryEntry" e
  WHERE NOT e."deleted" AND e."catalogId" IS NOT NULL`;

const CUTOFF = Prisma.sql`now() - ${MAX_AGE_DAYS} * interval '1 day'`;

/** The filter and the order of each age stage, after the last planned item. */
const AGE_STAGES: Readonly<
  Record<TmdbAgeStage, (position: TmdbAgePosition) => { where: Prisma.Sql; order: Prisma.Sql }>
> = {
  [TmdbAgeStage.Library]: ({ after }) => ({
    where: Prisma.sql`c."id" IN (${LINKED}) AND c."id" > ${after}::uuid
      AND (c."fetchedAt" IS NULL OR c."fetchedAt" < ${CUTOFF})`,
    order: Prisma.sql`c."id"`,
  }),
  [TmdbAgeStage.Unread]: ({ after }) => ({
    where: Prisma.sql`c."fetchedAt" IS NULL AND c."id" > ${after}::uuid
      AND c."id" NOT IN (${LINKED})`,
    order: Prisma.sql`c."id"`,
  }),
  [TmdbAgeStage.Old]: ({ after, afterTime }) => ({
    where: Prisma.sql`c."fetchedAt" < ${CUTOFF} AND c."id" NOT IN (${LINKED})
      ${
        afterTime
          ? // The first condition lets the index skip the earlier items.
            Prisma.sql`AND c."fetchedAt" >= ${afterTime}::timestamptz
              AND (c."fetchedAt", c."id") > (${afterTime}::timestamptz, ${after}::uuid)`
          : Prisma.empty
      }`,
    order: Prisma.sql`c."fetchedAt", c."id"`,
  }),
};

/** Returns the position before the first item of an age stage. */
export function ageStart(stage: TmdbAgeStage): TmdbAgePosition {
  return { stage, after: FIRST_ID, afterTime: null };
}

/**
 * Builds the query of the next due items of an age stage. The order ends with the item, so the
 * ties are the other TMDB references of the last item. The position then passes no unread one.
 */
export function dueTitlesQuery(position: TmdbAgePosition, limit: number): Prisma.Sql {
  const { where, order } = AGE_STAGES[position.stage](position);

  return Prisma.sql`
    SELECT c."id" AS "catalogId", r."externalId", c."fetchedAt"::text AS "fetchedAt"
    FROM "CatalogItem" c
    JOIN "CatalogReference" r ON r."catalogId" = c."id" AND r."source" = ${TMDB_PROVIDER}
    WHERE ${where} AND NOT c."upstreamMissing" AND c."category" IN (${Prisma.join(CATEGORIES)})
      AND ${REFRESHED_REFERENCE}
    ORDER BY ${order}
    FETCH FIRST (${limit}::bigint) ROWS WITH TIES`;
}

/** The selections and the changes state of the daily update. All times stay in SQL. */
export class TmdbDailyQueries {
  constructor(private readonly database: PrismaClient) {}

  /** Returns the next due items of the age rule. */
  dueTitles(position: TmdbAgePosition, limit: number): Promise<TmdbDueTitle[]> {
    return this.database.$queryRaw<TmdbDueTitle[]>(dueTitlesQuery(position, limit));
  }

  /** Returns the current and the previous year in UTC. */
  async recentYears(): Promise<[number, number]> {
    const [{ year }] = await this.database.$queryRaw<[{ year: number }]>`
      SELECT EXTRACT(YEAR FROM now() AT TIME ZONE 'UTC')::int AS "year"`;

    return [year, year - 1];
  }

  /**
   * Removes the changed IDs of an earlier run and returns the window since the last complete run.
   */
  async startChanges(): Promise<{ startedAt: string; from: string; to: string }> {
    const [state] = await this.database.$queryRaw<[{ lastRunAt: string | null }]>`
      INSERT INTO "CatalogSyncState" ("key", "data", "updatedAt")
      VALUES (${CHANGES_STATE_KEY}, '{"ids":[]}'::jsonb, now())
      ON CONFLICT ("key") DO UPDATE SET "data" = EXCLUDED."data", "updatedAt" = now()
      RETURNING "lastRunAt"::text AS "lastRunAt"`;
    // GREATEST ignores a null, so the first run reads the whole window.
    const [window] = await this.database.$queryRaw<
      [{ startedAt: string; from: string; to: string }]
    >`
      SELECT now()::text AS "startedAt",
        to_char(GREATEST(
          (${state.lastRunAt}::timestamptz AT TIME ZONE 'UTC')::date,
          (now() AT TIME ZONE 'UTC')::date - ${CHANGES_DAYS}::int
        ), 'YYYY-MM-DD') AS "from",
        to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS "to"`;

    return window;
  }

  /** Keeps the changed IDs that are in the catalog and that the provider still has. */
  async addChanged(ids: string[]): Promise<void> {
    await this.database.$executeRaw`
      UPDATE "CatalogSyncState"
      SET "data" = jsonb_build_object('ids', ("data"->'ids') || (
          SELECT COALESCE(jsonb_agg(r."externalId"), '[]'::jsonb)
          FROM "CatalogReference" r
          JOIN "CatalogItem" c ON c."id" = r."catalogId"
          WHERE r."source" = ${TMDB_PROVIDER} AND r."externalId" = ANY(${ids}::text[])
            AND NOT c."upstreamMissing" AND c."category" IN (${Prisma.join(CATEGORIES)})
            AND ${REFRESHED_REFERENCE})),
        "updatedAt" = now()
      WHERE "key" = ${CHANGES_STATE_KEY}`;
  }

  /** Removes repeated changed IDs and puts the titles of library entries first. */
  async orderChanged(): Promise<void> {
    await this.database.$executeRaw`
      UPDATE "CatalogSyncState" s
      SET "data" = jsonb_build_object('ids', (
          SELECT COALESCE(jsonb_agg(v."id" ORDER BY l."externalId" IS NULL, v."id"), '[]'::jsonb)
          FROM (SELECT DISTINCT "value" AS "id" FROM jsonb_array_elements_text(s."data"->'ids')) v
          LEFT JOIN (
            SELECT DISTINCT r."externalId"
            FROM "CatalogReference" r
            WHERE r."source" = ${TMDB_PROVIDER} AND r."catalogId" IN (${LINKED})
          ) l ON l."externalId" = v."id")),
        "updatedAt" = now()
      WHERE s."key" = ${CHANGES_STATE_KEY}`;
  }

  /** Returns the changed IDs from a position of the ordered list. */
  async changed(offset: number, limit: number): Promise<string[]> {
    const rows = await this.database.$queryRaw<Array<{ id: string }>>`
      SELECT v."id"
      FROM "CatalogSyncState" s,
        jsonb_array_elements_text(s."data"->'ids') WITH ORDINALITY AS v("id", "position")
      WHERE s."key" = ${CHANGES_STATE_KEY}
      ORDER BY v."position"
      OFFSET ${offset} LIMIT ${limit}`;

    return rows.map((row) => row.id);
  }

  /** Moves the last run to the start of the completed phase. */
  async finishChanges(startedAt: string): Promise<void> {
    await this.database.$executeRaw`
      UPDATE "CatalogSyncState"
      SET "lastRunAt" = ${startedAt}::timestamptz, "data" = '{}'::jsonb, "updatedAt" = now()
      WHERE "key" = ${CHANGES_STATE_KEY}`;
  }
}
