import { Category, QuickMarkingJobState, type QuickMarkingJob } from '@filecab/contracts';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import type { QueueCandidate, QueueTile } from './models/queue-build';
import type { QuickMarkingJobStore } from './quick-marking-job-store';

/** The build writes the tiles in batches of this size. */
const QUEUE_WRITE_BATCH = 1_000;

/**
 * Reads the catalog items of a category that can be in its base queue, with the database time for
 * the release check. Films and TV series without votes stay out, except the films of a collection,
 * which give the predecessors. Titles that TMDB or Kinopoisk marks as anime stay out of films and
 * TV series, like in the catalog search.
 */
export function loadQueueCandidates(
  database: Pick<PrismaClient, '$queryRaw'>,
  category: Category,
): Promise<QueueCandidate[]> {
  const condition =
    category === Category.Anime
      ? Prisma.sql`("shikimoriViewers" > 0 OR "franchise" IS NOT NULL)`
      : Prisma.sql`NOT "isAnime"
          AND ("kinopoiskVotes" > 0 OR "tmdbVotes" > 0 OR "franchise" IS NOT NULL)`;

  return database.$queryRaw<QueueCandidate[]>`
    SELECT "id"::text AS "id", "year", "genreKeys", "productionCountries", "releaseState",
      to_char("releaseDate", 'YYYY-MM-DD') AS "releaseDate",
      ("releaseState" IS DISTINCT FROM 'announced' AND CASE
        WHEN "releaseDate" IS NOT NULL THEN "releaseDate" <= (now() AT TIME ZONE 'UTC')::date
        WHEN "year" IS NOT NULL THEN "year" <= EXTRACT(YEAR FROM now() AT TIME ZONE 'UTC')
        ELSE TRUE END) AS "released",
      "isAdult", "shikimoriKind" AS "kind", "tmdbVotes", "kinopoiskVotes", "shikimoriViewers",
      "franchise", "prequelIds"::text[] AS "prequelIds"
    FROM "CatalogItem"
    WHERE "category" = ${category} AND ${condition}`;
}

/** Locks the job row of a build while this claim holds it and the build is not published. */
function ownedBuild(owned: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    SELECT 1 FROM "QuickMarkingJob" WHERE ${owned} AND "state" IN ('running', 'cancelled')
    FOR UPDATE`;
}

/**
 * Writes and publishes the rows of the base queue builds. Each write needs the lease of the build
 * job in this process, so a process that lost the job cannot change the rows.
 */
export class QueueBuildStore {
  constructor(
    private readonly database: PrismaClient,
    private readonly jobs: QuickMarkingJobStore,
  ) {}

  /** Adds tiles to the rows of a build. Returns false when this process no longer holds the job. */
  async write(buildId: string, tiles: readonly QueueTile[]): Promise<boolean> {
    for (let start = 0; start < tiles.length; start += QUEUE_WRITE_BATCH) {
      const batch = tiles.slice(start, start + QUEUE_WRITE_BATCH);
      const written = await this.whileOwned(buildId, async (transaction) => {
        await transaction.markQueueItem.createMany({
          data: batch.map((tile) => ({ buildId, ...tile })),
        });
      });

      if (!written) return false;
    }

    return true;
  }

  /**
   * Deletes the rows of a failed or stopped build. Changes nothing when this process no longer
   * holds the job or the build is published.
   */
  async discard(buildId: string): Promise<void> {
    await this.whileOwned(buildId, async (transaction) => {
      await transaction.markQueueItem.deleteMany({ where: { buildId } });
    });
  }

  /**
   * Makes a running build the current queue in one transaction: the job succeeds with its counts,
   * and the rows of all other builds go. Returns false and changes nothing when this process no
   * longer runs the job, for example after a stop or a lost lock.
   */
  async publish(buildId: string, counts: QuickMarkingJob['counts']): Promise<boolean> {
    const published = await this.jobs.owned(buildId, (owned) =>
      this.database.$transaction(async (transaction) => {
        const finished = await transaction.$executeRaw`
          UPDATE "QuickMarkingJob"
          SET "state" = ${QuickMarkingJobState.Succeeded}, "finishedAt" = now(),
            "lockedUntil" = NULL, "error" = NULL, "counts" = ${JSON.stringify(counts)}::jsonb
          WHERE ${owned} AND "state" = 'running'`;

        if (!finished) return false;

        await transaction.markQueueItem.deleteMany({ where: { buildId: { not: buildId } } });

        return true;
      }),
    );

    return published ?? false;
  }

  /**
   * Runs a task in a transaction that locks the job row of an unpublished build of this claim.
   * Returns false without the claim.
   */
  private async whileOwned(
    buildId: string,
    task: (transaction: Prisma.TransactionClient) => Promise<void>,
  ): Promise<boolean> {
    const done = await this.jobs.owned(buildId, (owned) =>
      this.database.$transaction(async (transaction) => {
        const rows = await transaction.$queryRaw<unknown[]>(ownedBuild(owned));

        if (!rows.length) return false;

        await task(transaction);

        return true;
      }),
    );

    return done ?? false;
  }
}
