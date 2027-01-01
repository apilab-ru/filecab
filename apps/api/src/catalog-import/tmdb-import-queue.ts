import type { Category } from '@filecab/contracts';
import { TMDB_PROVIDER, type TmdbDiscoverRow } from '../catalog/tmdb.models';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { CatalogImportEntryState } from './models/catalog-import-entry-state';
import type { TmdbQueuedTitle } from './models/tmdb-import';

/** Tells in SQL whether TMDB no longer has the title of a `CatalogReference` alias. */
function isMissing(alias: string): Prisma.Sql {
  return Prisma.sql`EXISTS (
    SELECT 1 FROM "CatalogImportEntry" missing
    WHERE missing."source" = ${TMDB_PROVIDER}
      AND missing."externalId" = ${Prisma.raw(alias)}."externalId"
      AND missing."state" = ${CatalogImportEntryState.Missing})`;
}

/** Tells in SQL whether the item of a TMDB reference `r` has another one that TMDB still has. */
const HAS_LIVE_REFERENCE = Prisma.sql`EXISTS (
  SELECT 1 FROM "CatalogReference" other
  WHERE other."catalogId" = r."catalogId" AND other."source" = ${TMDB_PROVIDER}
    AND other."externalId" <> r."externalId" AND NOT ${isMissing('other')})`;

/**
 * Tells in SQL whether a refresh reads the TMDB reference `r`. It skips a missing title when the
 * item has a live one. Without a live one, the item flag `upstreamMissing` stops the refresh.
 */
export const REFRESHED_REFERENCE = Prisma.sql`NOT (${isMissing('r')} AND ${HAS_LIVE_REFERENCE})`;

/**
 * Gives the popularity, vote count and release date of discover rows to the stored items. A
 * missing value keeps the stored one. Returns the number of changed items.
 */
export function updateItemsFromRows(
  database: Pick<Prisma.TransactionClient, '$executeRaw'>,
  rows: TmdbDiscoverRow[],
): Promise<number> {
  const titles = JSON.stringify([...new Map(rows.map((row) => [row.id, row])).values()]);

  return database.$executeRaw`
    UPDATE "CatalogItem" c
    SET "popularity" = v."popularity",
      "tmdbVotes" = COALESCE(v."tmdbVotes", c."tmdbVotes"),
      "releaseDate" = COALESCE(v."releaseDate"::date, c."releaseDate")
    FROM jsonb_to_recordset(${titles}::jsonb)
      AS v("id" text, "popularity" float8, "tmdbVotes" int, "releaseDate" text)
    JOIN "CatalogReference" r ON r."source" = ${TMDB_PROVIDER} AND r."externalId" = v."id"
    WHERE c."id" = r."catalogId" AND (
      c."popularity" IS DISTINCT FROM v."popularity"
      OR c."tmdbVotes" IS DISTINCT FROM COALESCE(v."tmdbVotes", c."tmdbVotes")
      OR c."releaseDate" IS DISTINCT FROM COALESCE(v."releaseDate"::date, c."releaseDate"))`;
}

/** Stores the TMDB titles to import in `CatalogImportEntry`. */
export class TmdbImportQueue {
  constructor(private readonly database: PrismaClient) {}

  /**
   * Adds the titles of discover pages. A known title keeps its state and gets the new popularity,
   * also in the catalog, as the vote count and release date do. `newRelease` marks a title that does not count as growth, also a
   * waiting title that is already in the queue.
   */
  async add(
    transaction: Prisma.TransactionClient,
    category: Category,
    rows: TmdbDiscoverRow[],
    newRelease = false,
  ): Promise<void> {
    // Titles can move between two pages during the scan.
    const titles = JSON.stringify([...new Map(rows.map((row) => [row.id, row])).values()]);

    await transaction.$executeRaw`
      INSERT INTO "CatalogImportEntry"
        ("source", "externalId", "category", "popularity", "year", "state", "newRelease")
      SELECT ${TMDB_PROVIDER}, v."id", ${category}, v."popularity", v."year",
        ${CatalogImportEntryState.Pending}, ${newRelease}
      FROM jsonb_to_recordset(${titles}::jsonb)
        AS v("id" text, "popularity" float8, "year" int)
      ON CONFLICT ("source", "externalId") DO UPDATE
      SET "popularity" = EXCLUDED."popularity", "year" = EXCLUDED."year",
        "newRelease" = "CatalogImportEntry"."newRelease" OR (
          EXCLUDED."newRelease"
          AND "CatalogImportEntry"."state" = ${CatalogImportEntryState.Pending})`;
    await updateItemsFromRows(transaction, rows);
  }

  /**
   * Counts the titles of a category in one state, with at least the given popularity. The titles
   * outside the import limits do not count, here and in the growth selections.
   */
  async count(category: Category, state: CatalogImportEntryState, popularity = 0): Promise<number> {
    return this.database.catalogImportEntry.count({
      where: {
        source: TMDB_PROVIDER,
        category,
        state,
        outsideLimits: false,
        popularity: { gte: popularity },
      },
    });
  }

  /** Returns the next titles of a category, most popular first. */
  async next(category: Category, popularity: number, limit: number): Promise<TmdbQueuedTitle[]> {
    return this.database.catalogImportEntry.findMany({
      where: {
        source: TMDB_PROVIDER,
        category,
        state: CatalogImportEntryState.Pending,
        outsideLimits: false,
        popularity: { gte: popularity },
      },
      select: { externalId: true, popularity: true },
      orderBy: [{ popularity: 'desc' }, { externalId: 'asc' }],
      take: limit,
    });
  }

  /** Returns the most popular stored title outside the given ones, or null. */
  async mostPopularImported(excluded: string[]): Promise<string | null> {
    const title = await this.database.catalogImportEntry.findFirst({
      where: {
        source: TMDB_PROVIDER,
        state: CatalogImportEntryState.Imported,
        externalId: { notIn: excluded },
      },
      select: { externalId: true },
      orderBy: { popularity: 'desc' },
    });

    return title?.externalId ?? null;
  }

  /** Returns the waiting new releases: first the titles of library entries, then by popularity. */
  async newReleases(limit: number): Promise<string[]> {
    const rows = await this.database.$queryRaw<Array<{ externalId: string }>>`
      SELECT q."externalId"
      FROM "CatalogImportEntry" q
      LEFT JOIN (
        SELECT DISTINCT r."externalId"
        FROM "LibraryEntry" e
        JOIN "CatalogReference" r ON r."catalogId" = e."catalogId" AND r."source" = ${TMDB_PROVIDER}
        WHERE NOT e."deleted"
      ) l ON l."externalId" = q."externalId"
      WHERE q."source" = ${TMDB_PROVIDER} AND q."state" = ${CatalogImportEntryState.Pending}
        AND q."newRelease"
      ORDER BY l."externalId" IS NULL, q."popularity" DESC, q."externalId"
      LIMIT ${limit}`;

    return rows.map((row) => row.externalId);
  }

  /** Counts the waiting growth titles of a category with at least the given popularity. */
  async countGrowth(category: Category, popularity: number): Promise<number> {
    return this.database.catalogImportEntry.count({
      where: {
        source: TMDB_PROVIDER,
        category,
        state: CatalogImportEntryState.Pending,
        newRelease: false,
        outsideLimits: false,
        popularity: { gte: popularity },
      },
    });
  }

  /**
   * Returns the next growth titles of a category: first the titles of library entries, then the
   * titles with at least the given popularity, most popular first.
   */
  async nextGrowth(category: Category, popularity: number, limit: number): Promise<string[]> {
    const linked = await this.database.$queryRaw<TmdbQueuedTitle[]>`
      SELECT q."externalId", q."popularity"
      FROM "CatalogImportEntry" q
      WHERE q."source" = ${TMDB_PROVIDER} AND q."state" = ${CatalogImportEntryState.Pending}
        AND q."category" = ${category} AND NOT q."outsideLimits"
        AND q."externalId" IN (
          SELECT r."externalId"
          FROM "LibraryEntry" e
          JOIN "CatalogReference" r
            ON r."catalogId" = e."catalogId" AND r."source" = ${TMDB_PROVIDER}
          WHERE NOT e."deleted")
      ORDER BY q."popularity" DESC, q."externalId"
      LIMIT ${limit}`;
    const first = linked.map((title) => title.externalId);
    const others = await this.database.catalogImportEntry.findMany({
      where: {
        source: TMDB_PROVIDER,
        category,
        state: CatalogImportEntryState.Pending,
        newRelease: false,
        outsideLimits: false,
        popularity: { gte: popularity },
        externalId: { notIn: first },
      },
      select: { externalId: true },
      orderBy: [{ popularity: 'desc' }, { externalId: 'asc' }],
      take: limit - first.length,
    });

    return [...first, ...others.map((title) => title.externalId)];
  }

  /** Counts the given titles of a category that are stored in the catalog. */
  async countImportedOf(category: Category, externalIds: string[]): Promise<number> {
    return this.database.catalogImportEntry.count({
      where: {
        source: TMDB_PROVIDER,
        category,
        state: CatalogImportEntryState.Imported,
        externalId: { in: externalIds },
      },
    });
  }

  /**
   * Saves the result of a title. A title outside the queue changes nothing. A failed refresh keeps
   * a stored title stored.
   */
  async mark(
    externalId: string,
    state: CatalogImportEntryState,
    popularity: number | null = null,
  ): Promise<void> {
    await this.database.$executeRaw`
      UPDATE "CatalogImportEntry"
      SET "state" = CASE
          WHEN "state" = ${CatalogImportEntryState.Imported}
            AND ${state} = ${CatalogImportEntryState.Failed} THEN "state"
          ELSE ${state} END,
        "popularity" = COALESCE(${popularity}::float8, "popularity"),
        "fetchedAt" = CASE WHEN ${state === CatalogImportEntryState.Imported}
          THEN now() ELSE "fetchedAt" END
      WHERE "source" = ${TMDB_PROVIDER} AND "externalId" = ${externalId}`;
  }

  /**
   * Saves that TMDB no longer has a title. Its catalog item stays. The item is missing only when
   * TMDB has none of its titles.
   */
  async markMissing(externalId: string): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      // The lock lets the last of several parallel reads of one item see the other results.
      await transaction.$queryRaw`
        SELECT c."id" FROM "CatalogItem" c
        JOIN "CatalogReference" r ON r."catalogId" = c."id"
        WHERE r."source" = ${TMDB_PROVIDER} AND r."externalId" = ${externalId}
        FOR UPDATE OF c`;
      await transaction.$executeRaw`
        INSERT INTO "CatalogImportEntry" ("source", "externalId", "category", "year", "state")
        SELECT r."source", r."externalId", c."category", c."year",
          ${CatalogImportEntryState.Missing}
        FROM "CatalogReference" r
        JOIN "CatalogItem" c ON c."id" = r."catalogId"
        WHERE r."source" = ${TMDB_PROVIDER} AND r."externalId" = ${externalId}
        ON CONFLICT DO NOTHING`;
      await transaction.catalogImportEntry.updateMany({
        where: { source: TMDB_PROVIDER, externalId },
        data: { state: CatalogImportEntryState.Missing },
      });
      await transaction.$executeRaw`
        UPDATE "CatalogItem" c
        SET "upstreamMissing" = true
        FROM "CatalogReference" r
        WHERE r."catalogId" = c."id" AND r."source" = ${TMDB_PROVIDER}
          AND r."externalId" = ${externalId} AND NOT ${HAS_LIVE_REFERENCE}`;
    });
  }

  /** Skips an anime title. An item that is already in the catalog stays and gets the anime mark. */
  async markAnime(externalId: string): Promise<void> {
    await this.mark(externalId, CatalogImportEntryState.Skipped);
    await this.database.catalogItem.updateMany({
      where: { references: { some: { source: TMDB_PROVIDER, externalId } } },
      data: { isAnime: true },
    });
  }

  /** Returns the failed titles to the queue. */
  async retryFailed(): Promise<void> {
    await this.database.catalogImportEntry.updateMany({
      where: { source: TMDB_PROVIDER, state: CatalogImportEntryState.Failed },
      data: { state: CatalogImportEntryState.Pending },
    });
  }
}
