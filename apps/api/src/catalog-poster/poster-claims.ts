import type { PrismaClient } from '../generated/prisma/client';
import { CatalogPosterState, type CatalogPosterOrigin } from './models/catalog-poster';

/** A claim older than 30 s is expired. Another instance can take it. */
const CLAIM_MS = 30_000;

/** The stored state of one poster row. */
export interface PosterRow {
  state: CatalogPosterState;
  /** The exact database time of the download, as text. */
  createdAt: string;
  /** The TMDB file name of the stored file, or null when it is unknown. */
  sourceFile: string | null;
}

/**
 * Claims `CatalogPoster` rows, so that one instance downloads a poster. The token of a claim is
 * its end time as database text. A new claim always gets a later time, so an instance that lost
 * its claim cannot use the old token.
 */
export class PosterClaims {
  constructor(private readonly database: PrismaClient) {}

  /** Reads the row of a catalog item. */
  async read(catalogId: string): Promise<PosterRow | null> {
    const rows = await this.database.$queryRaw<PosterRow[]>`
      SELECT "state", "createdAt"::text AS "createdAt", "sourceFile"
      FROM "CatalogPoster" WHERE "catalogId" = ${catalogId}::uuid`;

    return rows[0] ?? null;
  }

  /**
   * Claims the download of a poster. Returns null when a fresh claim or a stored file exists.
   * `missingSince` is the `createdAt` value of a stored row whose file is missing: the claim can
   * replace that row, but not a row that another instance stored after the check.
   */
  async claim(
    catalogId: string,
    origin: CatalogPosterOrigin,
    missingSince: string | null,
  ): Promise<string | null> {
    const rows = await this.database.$queryRaw<Array<{ token: string }>>`
      INSERT INTO "CatalogPoster" AS "poster" ("catalogId", "state", "claimedUntil", "origin", "pinned")
      VALUES (
        ${catalogId}::uuid,
        ${CatalogPosterState.Downloading},
        clock_timestamp() + ${CLAIM_MS} * interval '1 millisecond',
        ${origin},
        EXISTS (
          SELECT 1 FROM "LibraryEntry"
          WHERE "catalogId" = ${catalogId}::uuid AND NOT "deleted"
        )
      )
      ON CONFLICT ("catalogId") DO UPDATE SET
        "state" = EXCLUDED."state",
        "claimedUntil" = EXCLUDED."claimedUntil",
        "origin" = EXCLUDED."origin",
        "pinned" = EXCLUDED."pinned",
        "byteSize" = 0,
        "contentType" = NULL,
        "sourceFile" = NULL
      WHERE (
        "poster"."state" = ${CatalogPosterState.Downloading}
        AND ("poster"."claimedUntil" IS NULL OR "poster"."claimedUntil" <= clock_timestamp())
      ) OR (
        "poster"."state" = ${CatalogPosterState.Stored}
        AND "poster"."createdAt" = ${missingSince}::timestamptz
      )
      RETURNING "claimedUntil"::text AS "token"`;

    return rows[0]?.token ?? null;
  }

  /**
   * Claims the replacement of a stored file that is out of date. The row stays `stored`, so the
   * static route serves the old file until the new one is in the store. Returns null when a
   * fresh claim exists or the row changed after the check.
   */
  async claimStale(catalogId: string, createdAt: string): Promise<string | null> {
    const rows = await this.database.$queryRaw<Array<{ token: string }>>`
      UPDATE "CatalogPoster"
      SET "claimedUntil" = clock_timestamp() + ${CLAIM_MS} * interval '1 millisecond'
      WHERE "catalogId" = ${catalogId}::uuid
        AND "state" = ${CatalogPosterState.Stored}
        AND "createdAt" = ${createdAt}::timestamptz
        AND ("claimedUntil" IS NULL OR "claimedUntil" <= clock_timestamp())
      RETURNING "claimedUntil"::text AS "token"`;

    return rows[0]?.token ?? null;
  }

  /** Extends a claim after the wait for a slot. Returns the new token, or null for a lost claim. */
  async renew(catalogId: string, token: string): Promise<string | null> {
    const rows = await this.database.$queryRaw<Array<{ token: string }>>`
      UPDATE "CatalogPoster"
      SET "claimedUntil" = clock_timestamp() + ${CLAIM_MS} * interval '1 millisecond'
      WHERE "catalogId" = ${catalogId}::uuid AND "claimedUntil" = ${token}::timestamptz
      RETURNING "claimedUntil"::text AS "token"`;

    return rows[0]?.token ?? null;
  }

  /**
   * Ends a claim that stored no file. It deletes the row, or keeps the row of an old file that
   * the claim did not replace. A lost claim changes nothing.
   */
  async release(catalogId: string, token: string): Promise<void> {
    await this.database.$executeRaw`
      UPDATE "CatalogPoster" SET "claimedUntil" = NULL
      WHERE "catalogId" = ${catalogId}::uuid
        AND "state" = ${CatalogPosterState.Stored}
        AND "claimedUntil" = ${token}::timestamptz`;
    await this.database.$executeRaw`
      DELETE FROM "CatalogPoster"
      WHERE "catalogId" = ${catalogId}::uuid
        AND "state" = ${CatalogPosterState.Downloading}
        AND "claimedUntil" = ${token}::timestamptz`;
  }
}
