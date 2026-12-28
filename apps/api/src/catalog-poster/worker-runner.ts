import { isStoredPosterPath, type Snapshot } from '@filecab/contracts';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { catalogItemData } from '../catalog/catalog-item-data';
import {
  KinopoiskDayBudget,
  KINOPOISK_BUDGET_RESET_TIME_OF_DAY,
} from '../catalog/kinopoisk-day-budget';
import { PROVIDER_PACE_MS, sleep } from '../catalog/provider-pause';
import type { ApiEnvironment } from '../config/environment';
import type { PrismaClient } from '../generated/prisma/client';
import type { LibraryMutationService } from '../library/mutation.service';
import type { CatalogPosterService } from './catalog-poster.service';
import { PosterOutcomeStatus } from './models/catalog-poster';
import { pauseLeftMs, reportPosterWarning, startPause } from './poster-pause';
import { TMDB_FILE_NAME } from './poster-source';
import { storeKinopoiskVotes } from './quick-marking-kinopoisk-store';
import {
  KinopoiskLookupError,
  KinopoiskPosterClient,
  type PosterLookup,
} from './worker-kinopoisk-client';
import {
  selectDownloadTitles,
  selectLookupTitles,
  selectUnfinishedLinks,
  WAIT_PREFIX,
  type DownloadTitle,
  type LookupTitle,
} from './worker-queue';

/** The job names of `CatalogScheduledRun`: the daily starts and the finished runs. */
export const POSTER_RUN_JOB = 'catalog-poster';

export const POSTER_FINISHED_JOB = 'catalog-poster-finished';

/** The `ProviderPause` row that lets one instance work at a time. */
export const WORKER_LEASE = 'catalog-poster-worker';

/** The `ProviderPause` row that stops the lookups after a failed request. */
export const LOOKUP_PAUSE = 'catalog-poster-lookup';

/** Longer than one download with its wait, or one lookup. */
const LEASE_MS = 3 * 60 * 1000;

/** A loop over many titles renews the lease after this time. */
const LEASE_RENEW_MS = LEASE_MS / 3;

const LOOKUP_PAUSE_MS = 60 * 60 * 1000;

/** The wait before a new try of a download, for each result that stored no file. */
const UNAVAILABLE_WAIT_MS = 7 * 24 * 60 * 60 * 1000;

const FULL_WAIT_MS = 24 * 60 * 60 * 1000;

const BUSY_WAIT_MS = 10 * 60 * 1000;

/** A run stays open for new tries only this long after its start, so that it always ends. */
const RETRY_WINDOW_MS = 6 * 60 * 60 * 1000;

/** After this many temporary failures in a row, the worker waits for the next poll. */
const MAX_FAILURES = 10;

/** Large, because one query walks past all titles that have their file already. */
const DOWNLOAD_BATCH = 500;

/** The parts of the environment that the worker uses. */
export type PosterWorkerEnvironment = Pick<ApiEnvironment, 'catalog' | 'providers'>;

/** Replaces the outside world in tests. */
export interface PosterWorkerSettings {
  fetch?: typeof fetch;
  /** The wait after each lookup. */
  paceMs?: number;
  /** The time after which a loop over titles renews the lease. */
  leaseRenewMs?: number;
}

/**
 * Returns the next daily start after the current one as epoch milliseconds. The start of the
 * day is at the reset time of the last token read, or at 21:00 UTC before the first one.
 */
export async function nextPosterRunAt(database: PrismaClient): Promise<number> {
  const [row] = await database.$queryRaw<[{ next: number }]>`
    SELECT (EXTRACT(EPOCH FROM (
      (date_trunc('day', (now() AT TIME ZONE 'UTC') - "time") + "time" + interval '1 day')
        AT TIME ZONE 'UTC'
    )) * 1000)::float8 AS "next"
    FROM (SELECT ${KINOPOISK_BUDGET_RESET_TIME_OF_DAY} AS "time") AS "reset"`;

  return row.next;
}

/** The result of one try to look up a batch. */
enum LookupStep {
  Looked = 'looked',
  /** No lookup is left for this day. */
  Done = 'done',
  /** A temporary failure. A later poll tries again. */
  Later = 'later',
}

/**
 * Finds Russia poster links in advance, most popular titles first: Kinopoisk lookups within
 * the poster share of the day budget, else downloads of TMDB posters. The queue is derived from
 * the data, so a run continues after a restart. One instance works at a time.
 */
export class CatalogPosterWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly budget: KinopoiskDayBudget;
  private readonly kinopoisk: KinopoiskPosterClient | null;
  private readonly paceMs: number;
  private readonly leaseRenewMs: number;
  private readonly stop = new AbortController();
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private lease = '';
  /** The process time of the last lease renewal, for durations only. */
  private leaseRenewedAt = 0;
  /** The start of a run that has nothing to do until a wait ends, else null. */
  private waitingRun: string | null = null;

  constructor(
    private readonly database: PrismaClient,
    private readonly environment: PosterWorkerEnvironment,
    private readonly posters: CatalogPosterService,
    private readonly mutations: LibraryMutationService,
    private readonly pollMs: number | null = null,
    settings: PosterWorkerSettings = {},
  ) {
    const { enabled, origin, apiKey, dailyRequests } = environment.providers.kinopoisk;
    this.budget = new KinopoiskDayBudget(database, dailyRequests);
    this.kinopoisk =
      enabled && apiKey ? new KinopoiskPosterClient(origin, apiKey, settings.fetch) : null;
    this.paceMs = settings.paceMs ?? PROVIDER_PACE_MS.kinopoisk!;
    this.leaseRenewMs = settings.leaseRenewMs ?? LEASE_RENEW_MS;
  }

  onApplicationBootstrap(): void {
    if (!this.pollMs || this.timer || !this.enabled()) return;

    this.timer = setInterval(() => void this.tick(), this.pollMs);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);

    this.timer = null;
    this.stop.abort();
    await this.running;
  }

  /** Starts a due run and continues an unfinished one. Reports failures; never rejects. */
  tick(): Promise<void> {
    if (this.running || !this.enabled() || this.stop.signal.aborted)
      return this.running ?? Promise.resolve();

    this.running = this.run()
      .catch((error: unknown) => {
        Sentry.captureException(error);
      })
      .finally(() => {
        this.running = null;
      });

    return this.running;
  }

  /** The schedule needs TMDB, a poster directory and `CATALOG_SCHEDULE_ENABLED`. */
  private enabled(): boolean {
    return this.environment.catalog.schedule.enabled && this.posters.canDownload();
  }

  /** Works on an active run while this instance holds the lease. */
  private async run(): Promise<void> {
    await this.startDueRun();

    if (!(await this.hasActiveRun()) || (await this.stillWaiting())) return;

    if (!(await this.takeLease())) return;

    try {
      await this.database.$executeRaw`
        DELETE FROM "ProviderPause"
        WHERE "provider" LIKE ${`${WAIT_PREFIX}%`} AND "pausedUntil" <= now()`;

      await this.finishLinks();

      if (await this.work()) await this.finishRun();
    } finally {
      await this.database.$executeRaw`
        UPDATE "ProviderPause" SET "pausedUntil" = clock_timestamp()
        WHERE "provider" = ${WORKER_LEASE} AND "pausedUntil" = ${this.lease}::timestamptz`;
    }
  }

  /** Publishes and cleans up the links that a stopped or failed earlier step left. */
  private async finishLinks(): Promise<void> {
    for (const { catalogId, hasFile } of await selectUnfinishedLinks(this.database)) {
      if (!(await this.keepLease())) return;

      await this.publishLink(catalogId, hasFile);
    }
  }

  /**
   * Publishes a found link, then deletes the stored file. The file row stays after a failed
   * publication, so that a later run tries again.
   */
  private async publishLink(catalogId: string, hasFile: boolean): Promise<void> {
    try {
      await this.mutations.refreshCatalogEntries(catalogId);

      if (hasFile) await this.posters.deleteFile(catalogId);
    } catch (error) {
      Sentry.captureException(error);
    }
  }

  /** Runs until nothing is left. Returns false when a later poll must continue the run. */
  private async work(): Promise<boolean> {
    let full = false;
    let failures = 0;
    this.waitingRun = null;

    while (await this.renewLease()) {
      const lookup = await this.lookup();

      if (lookup === LookupStep.Looked) {
        // Found links can free space in the store.
        full = false;
        continue;
      }

      const titles = await selectDownloadTitles(this.database, full, DOWNLOAD_BATCH);

      if (!titles.length) {
        if (lookup !== LookupStep.Done) return false;

        if (!(await this.awaitsRetry())) return true;

        this.waitingRun = (await this.latestRun()).startedAt;

        return false;
      }

      if ((await this.posters.downloadPauseMs()) > 0) return false;

      for (const title of titles) {
        if (!(await this.renewLease())) return false;

        const status = await this.download(title);

        // At a stop, a refused download says nothing about the title.
        if (this.stop.signal.aborted || status === PosterOutcomeStatus.Paused) return false;

        failures = status === PosterOutcomeStatus.Busy ? failures + 1 : 0;

        // After the retry window, a failing source ends the run.
        if (failures >= MAX_FAILURES)
          return lookup === LookupStep.Done && !(await this.latestRun()).retryOpen;

        if (status === PosterOutcomeStatus.Full && !title.stale) {
          full = true;
          break;
        }
      }
    }

    return false;
  }

  /** Downloads one poster and notes when to try a title without a file again. */
  private async download(title: DownloadTitle): Promise<PosterOutcomeStatus> {
    let status = PosterOutcomeStatus.Unavailable;

    // A file name that the store does not accept gives no usable poster.
    if (TMDB_FILE_NAME.test(title.posterUrl.split('/').at(-1)!)) {
      try {
        status = (await this.posters.downloadForWorker(title.catalogId)).status;
      } catch (error) {
        Sentry.captureException(error);
        status = PosterOutcomeStatus.Busy;
      }
    }

    if (this.stop.signal.aborted) return status;

    if (status === PosterOutcomeStatus.Unavailable) await this.postpone(title, UNAVAILABLE_WAIT_MS);

    if (status === PosterOutcomeStatus.Busy) await this.postpone(title, BUSY_WAIT_MS);

    if (status === PosterOutcomeStatus.Full && title.stale)
      await this.postpone(title, FULL_WAIT_MS);

    return status;
  }

  /** Reads the latest start and tells whether that run can still stay open for new tries. */
  private async latestRun(): Promise<{ startedAt: string | null; retryOpen: boolean }> {
    const [row] = await this.database.$queryRaw<[{ startedAt: string | null; retryOpen: boolean }]>`
      SELECT max("startedAt")::text AS "startedAt",
        COALESCE(
          max("startedAt") > now() - ${RETRY_WINDOW_MS} * interval '1 millisecond', false
        ) AS "retryOpen"
      FROM "CatalogScheduledRun" WHERE "job" = ${POSTER_RUN_JOB}`;

    return row;
  }

  /**
   * Tells whether the run still waits only for postponed titles, so that a poll needs no queue
   * query: the same run, inside the retry window, and no wait has ended.
   */
  private async stillWaiting(): Promise<boolean> {
    if (!this.waitingRun) return false;

    const { startedAt, retryOpen } = await this.latestRun();

    if (startedAt !== this.waitingRun || !retryOpen) return false;

    const ended = await this.database.$queryRaw<unknown[]>`
      SELECT 1 FROM "ProviderPause"
      WHERE "provider" LIKE ${`${WAIT_PREFIX}%`} AND "pausedUntil" <= now()
      LIMIT 1`;

    return !ended.length;
  }

  /** Tells whether a title waits for a short time and the run can still take it. */
  private async awaitsRetry(): Promise<boolean> {
    if (!(await this.latestRun()).retryOpen) return false;

    const rows = await this.database.$queryRaw<unknown[]>`
      SELECT 1 FROM "ProviderPause"
      WHERE "provider" LIKE ${`${WAIT_PREFIX}%`}
        AND "pausedUntil" > now()
        AND "pausedUntil" <= now() + ${BUSY_WAIT_MS} * interval '1 millisecond'
      LIMIT 1`;

    return rows.length > 0;
  }

  /** Keeps a title out of the downloads. The Kinopoisk lookup still takes it. */
  private async postpone(title: DownloadTitle, milliseconds: number): Promise<void> {
    await startPause(this.database, `${WAIT_PREFIX}${title.catalogId}`, milliseconds);
  }

  /** Looks up one batch when the budget permits it. */
  private async lookup(): Promise<LookupStep> {
    const client = this.kinopoisk;
    const share = this.environment.catalog.posters.kinopoiskSharePercent;

    if (!client || !share) return LookupStep.Done;

    if ((await pauseLeftMs(this.database, LOOKUP_PAUSE)) > 0) return LookupStep.Later;

    try {
      let dayStart = await this.budget.dayStart();

      if (!dayStart) {
        if (!(await this.budget.saveToken(await client.token(this.stop.signal))))
          throw new KinopoiskLookupError('Invalid reset time');

        dayStart = await this.budget.dayStart();
      }

      if (!dayStart) return LookupStep.Later;

      // A spent budget needs no queue query.
      if (!(await this.budget.hasPosterBudget(share))) return LookupStep.Done;

      // Select before the reservation, so that only a request that goes out counts.
      const titles = await selectLookupTitles(this.database, dayStart);

      if (!titles.length || !(await this.budget.reservePosterRequest(share)))
        return LookupStep.Done;

      const found = await client.posters(
        titles[0]!.category,
        [...new Set(titles.map((title) => title.tmdbId))],
        this.stop.signal,
      );

      await this.apply(titles, found);
      await sleep(this.paceMs);

      return LookupStep.Looked;
    } catch (error) {
      if (!(error instanceof KinopoiskLookupError)) throw error;

      if (this.stop.signal.aborted) return LookupStep.Later;

      if (error.dayLimit) {
        await this.budget.markExhausted();

        return LookupStep.Done;
      }

      if (await startPause(this.database, LOOKUP_PAUSE, LOOKUP_PAUSE_MS))
        reportPosterWarning('catalog-poster-lookup-failed', error.message, {
          status: error.status,
        });

      return LookupStep.Later;
    }
  }

  /**
   * Stores all found links, notes the check of all titles and marks anime titles, then publishes the entries. The
   * first part is short, so no other instance looks up these titles again. After a lost lease,
   * the unfinished links of a later run publish the rest.
   */
  private async apply(titles: LookupTitle[], found: PosterLookup): Promise<void> {
    const { links, animeIds } = found;
    const stored: string[] = [];
    const anime = titles
      .filter(({ tmdbId }) => animeIds.has(tmdbId))
      .map((title) => title.catalogId);

    for (const { catalogId, tmdbId } of titles) {
      const link = links.get(tmdbId);

      if (link && (await this.storeLink(catalogId, link))) stored.push(catalogId);
    }

    await this.database.$executeRaw`
      UPDATE "CatalogItem"
      SET "posterCheckedAt" = now(), "isAnime" = "isAnime" OR "id" = ANY(${anime}::uuid[])
      WHERE "id" = ANY(${titles.map((title) => title.catalogId)}::uuid[])`;

    await storeKinopoiskVotes(this.database, titles, found);

    for (const catalogId of stored) {
      if (!(await this.keepLease())) return;

      await this.publishLink(catalogId, true);
    }
  }

  /**
   * Replaces a stored file path with a Kinopoisk link. The row lock keeps the fields that a
   * concurrent refresh writes. Returns false when the title has another link by now.
   */
  private storeLink(catalogId: string, link: string): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      const [row] = await transaction.$queryRaw<
        Array<{ snapshot: Snapshot; alternativeTitles: string[] }>
      >`
        SELECT "snapshot", "alternativeTitles" FROM "CatalogItem"
        WHERE "id" = ${catalogId}::uuid
        FOR UPDATE`;
      const current = row?.snapshot.posterUrlRu;

      if (!row || !current || !isStoredPosterPath(current)) return false;

      const { posterUrl } = row.snapshot;
      const snapshot: Snapshot = {
        ...row.snapshot,
        // Without a TMDB poster, the global link takes the Kinopoisk URL too.
        posterUrl: !posterUrl || isStoredPosterPath(posterUrl) ? link : posterUrl,
        posterUrlRu: link,
      };
      await transaction.catalogItem.update({
        where: { id: catalogId },
        data: await catalogItemData(transaction, snapshot, row.alternativeTitles),
      });

      return true;
    });
  }

  /**
   * Records the start of the day when it is due: at the reset time of the last token read, or
   * at 21:00 UTC before the first one. Only one instance records a start.
   */
  private async startDueRun(): Promise<void> {
    await this.database.$executeRaw`
      WITH "reset" AS (
        SELECT ${KINOPOISK_BUDGET_RESET_TIME_OF_DAY} AS "time"
      ), "due" AS (
        SELECT date_trunc('day', (now() AT TIME ZONE 'UTC') - "time") + "time" AS "start"
        FROM "reset"
      )
      INSERT INTO "CatalogScheduledRun" ("job", "date", "startedAt")
      SELECT ${POSTER_RUN_JOB}, to_char("start", 'YYYY-MM-DD'), now() FROM "due"
      WHERE NOT EXISTS (
        SELECT 1 FROM "CatalogScheduledRun"
        WHERE "job" = ${POSTER_RUN_JOB} AND "startedAt" >= "due"."start" AT TIME ZONE 'UTC'
      )
      ON CONFLICT ("job", "date") DO NOTHING`;
  }

  /** A run is active while its start is later than the last finished run. */
  private async hasActiveRun(): Promise<boolean> {
    const [row] = await this.database.$queryRaw<[{ active: boolean }]>`
      SELECT COALESCE(
        max("startedAt") FILTER (WHERE "job" = ${POSTER_RUN_JOB})
          > COALESCE(max("startedAt") FILTER (WHERE "job" = ${POSTER_FINISHED_JOB}), '-infinity'),
        false
      ) AS "active"
      FROM "CatalogScheduledRun" WHERE "job" IN (${POSTER_RUN_JOB}, ${POSTER_FINISHED_JOB})`;

    return row.active;
  }

  /** Notes the end of the run. */
  private async finishRun(): Promise<void> {
    await this.database.$executeRaw`
      INSERT INTO "CatalogScheduledRun" ("job", "date", "startedAt")
      VALUES (${POSTER_FINISHED_JOB}, to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD'), now())
      ON CONFLICT ("job", "date") DO UPDATE SET "startedAt" = now()`;
  }

  /** Takes the lease when no other instance holds it. */
  private async takeLease(): Promise<boolean> {
    const [row] = await this.database.$queryRaw<Array<{ token: string }>>`
      INSERT INTO "ProviderPause" AS "lease" ("provider", "pausedUntil")
      VALUES (${WORKER_LEASE}, clock_timestamp() + ${LEASE_MS} * interval '1 millisecond')
      ON CONFLICT ("provider") DO UPDATE SET "pausedUntil" = EXCLUDED."pausedUntil"
      WHERE "lease"."pausedUntil" <= clock_timestamp()
      RETURNING "pausedUntil"::text AS "token"`;

    if (row) {
      this.lease = row.token;
      this.leaseRenewedAt = performance.now();
    }

    return Boolean(row);
  }

  /** Extends the lease when it is time. Returns false at a stop or after a lost lease. */
  private async keepLease(): Promise<boolean> {
    if (this.stop.signal.aborted) return false;

    if (performance.now() - this.leaseRenewedAt < this.leaseRenewMs) return true;

    return this.renewLease();
  }

  /** Extends the lease. Returns false at a stop or when another instance took it. */
  private async renewLease(): Promise<boolean> {
    if (this.stop.signal.aborted) return false;

    const [row] = await this.database.$queryRaw<Array<{ token: string }>>`
      UPDATE "ProviderPause"
      SET "pausedUntil" = clock_timestamp() + ${LEASE_MS} * interval '1 millisecond'
      WHERE "provider" = ${WORKER_LEASE} AND "pausedUntil" = ${this.lease}::timestamptz
      RETURNING "pausedUntil"::text AS "token"`;

    if (row) {
      this.lease = row.token;
      this.leaseRenewedAt = performance.now();
    }

    return Boolean(row);
  }
}
