import { ApiErrorCode, CatalogImportOutcome } from '@filecab/contracts';
import { reportFailure } from '../catalog/catalog-record-report';
import { parallelLimit } from '../catalog/parallel-limit';
import { providerPause } from '../catalog/provider-pause';
import { TMDB_PROVIDER, type TmdbTitleResult } from '../catalog/tmdb.models';
import { TmdbRejectionError } from '../catalog/tmdb.normalization';
import { isDatabaseReachable } from '../database/is-database-reachable';
import { isWriteConflict } from '../database/write-conflict';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import { CatalogImportEntryState } from './models/catalog-import-entry-state';
import type { ImportJobActive } from './model-import-source';
import type { TmdbImportApi, TmdbReadSummary } from './models/tmdb-import';
import type { TmdbImportQueue } from './tmdb-import-queue';
import { runPaced } from './tmdb-paced';

/** This many outage errors without a later answer of TMDB stop the list. */
const OUTAGE_ERRORS = 5;

/** A stable title that the reader requests when no stored title gives a good answer. */
const PROBE_TITLE = 'movie/603';

/** The upstream statuses of rejected credentials. They never concern one title. */
const DENIED_STATUSES = new Set([401, 403]);

/** The Prisma code of a transaction that got no connection in time. */
const NO_TRANSACTION_CODE = 'P2028';

/**
 * At most this many titles write to the database at the same time. The pool has 5 connections, and
 * the user requests share it.
 */
const MAX_PARALLEL_WRITES = 3;

/** The queue state after each result. An operator import reads a conflict again. */
const RESULT_STATES: Readonly<Record<TmdbTitleResult['outcome'], CatalogImportEntryState>> = {
  [CatalogImportOutcome.Created]: CatalogImportEntryState.Imported,
  [CatalogImportOutcome.MatchedKinopoisk]: CatalogImportEntryState.Imported,
  [CatalogImportOutcome.Refreshed]: CatalogImportEntryState.Imported,
  [CatalogImportOutcome.SkippedAnime]: CatalogImportEntryState.Skipped,
  [CatalogImportOutcome.UpstreamMissing]: CatalogImportEntryState.Missing,
  [CatalogImportOutcome.Conflicts]: CatalogImportEntryState.Failed,
};

/** A title that could not be read. */
interface TitleFailure {
  id: string;
  error: unknown;
  /** The position of the failure in the order of all starts and ends of requests. */
  endedAt: number;
}

/** Tells whether the error is an outage or a timeout. One broken title can also cause it. */
function isOutage(error: unknown): boolean {
  return (
    error instanceof ApiException &&
    (error.code === ApiErrorCode.ProviderUnavailable ||
      error.code === ApiErrorCode.TransportError) &&
    !DENIED_STATUSES.has(error.providerDiagnostic?.upstreamStatus ?? 0)
  );
}

/** Tells whether a transaction failed only because of the load, so that it can succeed later. */
function isTransactionFailure(error: unknown): boolean {
  return (
    isWriteConflict(error) || (error as { code?: unknown } | null)?.code === NO_TRANSACTION_CODE
  );
}

/** Reports a title that the job could not store as a warning. */
function reportTitle(jobId: string, { id, error }: TitleFailure): void {
  reportFailure(error, {
    code: 'catalog-import-item-failed',
    provider: TMDB_PROVIDER,
    itemId: id,
    subject: `TMDB import skipped ${id}`,
    context: { jobId },
  });
}

/** Reads and stores a list of titles for every TMDB job phase that reads details. */
export class TmdbTitleReader {
  private readonly writeLimit = parallelLimit(MAX_PARALLEL_WRITES);

  constructor(
    private readonly database: PrismaClient,
    private readonly api: Pick<TmdbImportApi, 'readTitle'>,
    private readonly queue: TmdbImportQueue,
    private readonly perSecond: number,
  ) {}

  /**
   * Reads the titles in order, marks them in the queue and counts the outcomes. A failure of one
   * title fails only that title. A rate limit, an outage or a database failure stops the list. It
   * is thrown only when no title was finished, so that no count is lost. The unfinished titles
   * stay in the queue, so the next call meets the same failure. A phase that does not take its
   * titles from the queue must read `unfinished` again.
   *
   * A failure belongs to its title only when TMDB then gives a good answer for another title. The
   * request of that answer must start after the failure, because an earlier request can end well
   * at the start of an outage. Without such an answer, the reader requests known titles that did
   * not fail.
   */
  async read(
    jobId: string,
    ids: string[],
    signal: AbortSignal,
    active: ImportJobActive,
  ): Promise<TmdbReadSummary> {
    const summary: TmdbReadSummary = { counts: {}, entries: 0, unfinished: [] };
    const unfinished = new Set(ids);
    const count = (id: string, outcome: CatalogImportOutcome) => {
      unfinished.delete(id);
      summary.counts[outcome] = (summary.counts[outcome] ?? 0) + 1;
    };
    const failed: TitleFailure[] = [];
    /** Failures without a later good answer of TMDB. */
    let suspects: TitleFailure[] = [];
    /** Transactions that failed because of the load. Their titles stay unfinished. */
    const conflicts: unknown[] = [];
    let clock = 0;

    const failure = await runPaced(
      ids,
      { perSecond: this.perSecond, signal, isActive: active },
      async (id) => {
        clock += 1;
        const startedAt = clock;

        try {
          const result = await this.api.readTitle(id, this.writeLimit);
          await this.writeLimit(() => this.save(id, result));
          count(id, result.outcome);
          summary.entries += 'entries' in result ? result.entries : 0;
        } catch (error) {
          if (isTransactionFailure(error)) {
            conflicts.push(error);

            return;
          }

          if (!(error instanceof TmdbRejectionError)) {
            if (!isOutage(error) && (await this.stopsList(error))) throw error;

            clock += 1;
            suspects.push({ id, error, endedAt: clock });

            if (suspects.filter((item) => isOutage(item.error)).length >= OUTAGE_ERRORS)
              throw error;

            return;
          }

          await this.writeLimit(() => this.queue.mark(id, CatalogImportEntryState.Skipped));
          count(id, CatalogImportOutcome.Failed);
        }

        failed.push(...suspects.filter((item) => item.endedAt < startedAt));
        suspects = suspects.filter((item) => item.endedAt > startedAt);
      },
    );

    // After a stop with finished titles, the next call reads the suspects again.
    const stopped = failure !== null && unfinished.size < ids.length;

    if (suspects.length && !stopped && !signal.aborted && (await this.answers(suspects)))
      failed.push(...suspects.splice(0));

    for (const item of failed) {
      await this.queue.mark(item.id, CatalogImportEntryState.Failed);
      count(item.id, CatalogImportOutcome.Failed);
      reportTitle(jobId, item);
    }

    const [cause] = [failure, ...suspects, ...conflicts.map((error) => ({ error }))].filter(
      (item) => item !== null,
    );

    if (cause && unfinished.size === ids.length) throw cause.error;

    return { ...summary, unfinished: [...unfinished] };
  }

  /** Saves the result of a title in the queue. */
  private async save(id: string, result: TmdbTitleResult): Promise<void> {
    if (result.outcome === CatalogImportOutcome.UpstreamMissing) return this.queue.markMissing(id);

    if (result.outcome === CatalogImportOutcome.SkippedAnime) return this.queue.markAnime(id);

    await this.queue.mark(
      id,
      RESULT_STATES[result.outcome],
      'popularity' in result ? result.popularity : null,
    );
  }

  /** Tells whether a failure concerns all titles: a provider limit or a database outage. */
  private async stopsList(error: unknown): Promise<boolean> {
    if (error instanceof ApiException) return providerPause(error, 0) !== null;

    return !(await isDatabaseReachable(this.database));
  }

  /** Tells whether TMDB gives a good detail of a title that is not in doubt. */
  private async answers(suspects: TitleFailure[]): Promise<boolean> {
    const excluded = suspects.map((item) => item.id);
    const stored = await this.queue.mostPopularImported(excluded);
    const known = new Set([stored, PROBE_TITLE]);

    for (const id of known) {
      if (id === null || excluded.includes(id)) continue;

      try {
        await this.api.readTitle(id, this.writeLimit);

        return true;
      } catch {
        // The stored title can also be broken, so the next one decides.
      }
    }

    return false;
  }
}
