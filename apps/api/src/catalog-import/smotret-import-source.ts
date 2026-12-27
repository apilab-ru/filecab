import {
  ApiErrorCode,
  CatalogImportJobKind,
  CatalogImportJobState,
  CatalogImportOutcome,
  CatalogImportPhase,
  mergeCatalogSnapshots,
} from '@filecab/contracts';
import type { CatalogIdentityService } from '../catalog/catalog-identity.service';
import { reportFailure } from '../catalog/catalog-record-report';
import { WITHOUT_PROVIDER_DESCRIPTION } from '../catalog/provider-description';
import { itemFailure, providerPause } from '../catalog/provider-pause';
import { SmotretAnimeAdapter, type SmotretSeriesRecord } from '../catalog/smotret-anime.adapter';
import { unchangedRatings } from '../catalog/unchanged-ratings';
import type { ApiEnvironment } from '../config/environment';
import { isDatabaseReachable } from '../database/is-database-reachable';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import type { LibraryMutationService } from '../library/mutation.service';
import { MutationError } from '../library/proposals';
import { ProviderRateLimiter } from '../list-sync/provider-rate-limiter';
import {
  ImportStepResult,
  type ImportJobActive,
  type ImportJobContext,
  type ImportPosition,
  type ImportSource,
  type ImportStep,
} from './model-import-source';

const PROVIDER = 'smotret';

/** The `ProviderRequestSlot` name of the import. User searches do not use it. */
const RATE_SLOTS = 'smotret-import';

/** At most 1 import request each second, for all jobs and API instances. */
const RATE_WINDOWS = [{ windowMs: 1000, max: 1 }];

/**
 * A list page of 1000 series is larger and slower than a search. The import makes one attempt
 * for each request, so that every request takes a slot and a 429 is never retried.
 */
const IMPORT_BUDGETS = { timeoutMs: 30_000, maxResponseBytes: 16 * 1024 * 1024, retries: 0 };

/** After this many waits in a row for an outage, the job gives up on the request. */
const MAX_OUTAGE_ATTEMPTS = 8;

/**
 * After this many failed series details in a row, the job stops: the provider schema probably
 * changed.
 */
const MAX_FAILED_DETAILS = 20;

/**
 * A list page of at least this many rows that all fail stops the job: the provider schema
 * probably changed. A smaller page, as of new series, can hold only bad records.
 */
const MIN_FAILED_PAGE_ROWS = 10;

/** The detail phase selects this many incomplete series with one query. */
const DETAIL_BATCH = 100;

/** A series that failed, with the safe parts of the reason. */
interface SeriesFailure {
  id: string;
  status: number;
  code: ApiErrorCode;
  message: string;
}

/** The durable positions of a Smotret import beyond the phase and the cursor. */
interface SmotretProgress {
  /** The list phase started after this series ID. */
  from: number;
  /** The largest series ID that the list phase received. */
  largest: number;
  /** Selected series IDs that the detail phase did not read yet, in ascending order. */
  batch?: number[];
  /** Waits in a row for an outage or a timeout. */
  attempts?: number;
  /** The last series failed because of an outage, so another such series ends the job. */
  skipped?: boolean;
  /** Series details that failed in a row. They are reported only when the row ends. */
  failures?: SeriesFailure[];
}

/** What storing one series did. */
interface StoredSeries {
  outcome: CatalogImportOutcome;
  entries: number;
}

/** The services of the Smotret import source. */
export interface SmotretImportSourceOptions {
  environment: ApiEnvironment;
  database: PrismaClient;
  identity: CatalogIdentityService;
  mutations: LibraryMutationService;
  /** Replaces the global fetch in tests. */
  fetcher?: typeof fetch;
}

/** Tells whether the provider refused the request (403) or limited it (429). */
function refused(error: unknown): error is ApiException {
  if (!(error instanceof ApiException)) return false;

  if (error.code === ApiErrorCode.RateLimited) return true;

  // The adapter marks a denial as unavailable and, unlike an outage, not retryable.
  return error.code === ApiErrorCode.ProviderUnavailable && !error.retryable;
}

/** Tells whether the error is a temporary outage or timeout. */
function outage(error: unknown): boolean {
  return (
    error instanceof ApiException &&
    (error.code === ApiErrorCode.ProviderUnavailable || error.code === ApiErrorCode.TransportError)
  );
}

/** Reports an import problem of one series, or of the whole job without a series ID. */
function report(
  level: 'warning' | 'error',
  code: string,
  jobId: string,
  seriesId: string | null,
  error: ApiException,
): void {
  reportFailure(error, {
    code,
    level,
    provider: PROVIDER,
    itemId: seriesId,
    subject: `Smotret import${seriesId ? ` of series ${seriesId}` : ''}`,
    context: { jobId },
  });
}

/** Reports each failed series as a warning. */
function reportSeries(jobId: string, failures: SeriesFailure[] = []): void {
  for (const { id, status, code, message } of failures)
    report(
      'warning',
      'catalog-import-item-failed',
      jobId,
      id,
      new ApiException(status, code, message),
    );
}

/** Returns the outcome of a series failure. */
function outcomeOf(failure: SeriesFailure): CatalogImportOutcome {
  return failure.code === ApiErrorCode.Conflict
    ? CatalogImportOutcome.Conflicts
    : CatalogImportOutcome.Failed;
}

/** Returns the series ID of a list row, or null when the row has none. */
function rowId(row: unknown): number | null {
  const id = (row as { id?: unknown } | null)?.id;

  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Builds the step that keeps the position of the job. */
function keep(job: ImportJobContext, step: Partial<ImportStep> = {}): ImportStep {
  return {
    result: ImportStepResult.Continue,
    phase: job.phase,
    cursor: job.cursor,
    progress: job.progress,
    ...step,
  };
}

/** Ends the job because the provider refused it or its answer cannot be used. */
function stop(job: ImportJobContext, error: ApiException): ImportStep {
  report('error', 'catalog-import-stopped', job.jobId, null, error);

  return keep(job, { result: ImportStepResult.Stop, error: error.safeMessage });
}

/**
 * Imports the Smotret series through the documented API: first the list by `afterId`, then the
 * detail of each series without a description or episodes. See
 * specs/integration-smotret-anime-spec.md#import-job.
 */
export class SmotretImportSource implements ImportSource {
  readonly provider = PROVIDER;

  private readonly adapter: SmotretAnimeAdapter;
  private readonly pace: ProviderRateLimiter;

  constructor(private readonly options: SmotretImportSourceOptions) {
    const { environment, database, identity, fetcher } = options;

    // An own adapter instance has its own request queue, apart from the user searches.
    this.adapter = new SmotretAnimeAdapter(
      environment.providers.smotret.origin,
      { ...environment.catalog, budgets: { ...environment.catalog.budgets, ...IMPORT_BUDGETS } },
      identity,
      'Filecab catalog integration',
      fetcher,
    );
    this.pace = new ProviderRateLimiter(database, RATE_SLOTS, RATE_WINDOWS);
  }

  available(): boolean {
    const { enabled, importEnabled } = this.options.environment.providers.smotret;

    return enabled && importEnabled;
  }

  /** The schedule imports new series only while the last finished import is complete. */
  async scheduledKind(): Promise<CatalogImportJobKind | null> {
    if (!this.available()) return null;

    // A cancelled job did not end the import, so it does not change the schedule.
    const [last] = await this.options.database.$queryRaw<Array<{ state: string }>>`
      SELECT "state" FROM "CatalogImportJob"
      WHERE "provider" = ${PROVIDER}
        AND "state" IN (${CatalogImportJobState.Succeeded}, ${CatalogImportJobState.Failed})
      ORDER BY "createdAt" DESC
      LIMIT 1`;

    return last?.state === CatalogImportJobState.Succeeded ? CatalogImportJobKind.NewSeries : null;
  }

  async start(kind: CatalogImportJobKind): Promise<ImportPosition> {
    const from = kind === CatalogImportJobKind.NewSeries ? await this.lastImportedId() : 0;

    return {
      phase: CatalogImportPhase.List,
      cursor: String(from),
      progress: { from, largest: from },
    };
  }

  async step(
    job: ImportJobContext,
    signal: AbortSignal,
    active: ImportJobActive,
  ): Promise<ImportStep> {
    if (signal.aborted) return keep(job);

    if (job.phase === CatalogImportPhase.Detail) return this.detailStep(job, signal);

    return this.listStep(job, signal, active);
  }

  /** Returns the largest series ID of the last complete import, or 0. */
  private async lastImportedId(): Promise<number> {
    const [last] = await this.options.database.$queryRaw<Array<{ largest: string | null }>>`
      SELECT "progress" ->> 'largest' AS "largest" FROM "CatalogImportJob"
      WHERE "provider" = ${PROVIDER} AND "state" = ${CatalogImportJobState.Succeeded}
      ORDER BY "createdAt" DESC
      LIMIT 1`;

    return Number(last?.largest ?? 0);
  }

  /** Stores one list page. An empty page starts the detail phase. */
  private async listStep(
    job: ImportJobContext,
    signal: AbortSignal,
    active: ImportJobActive,
  ): Promise<ImportStep> {
    const progress = job.progress as unknown as SmotretProgress;
    const after = Number(job.cursor ?? 0);
    let rows: unknown[];

    await this.pace.acquire();

    try {
      rows = await this.adapter.listSeriesAfter(after);
    } catch (error) {
      if (refused(error)) return stop(job, error);

      if (outage(error)) return this.pause(job, error as ApiException);

      if (error instanceof ApiException) return stop(job, error);

      throw error;
    }

    const next = { from: progress.from, largest: progress.largest };

    if (!rows.length)
      return keep(job, {
        phase: CatalogImportPhase.Detail,
        cursor: String(progress.from),
        progress: next,
      });

    // A row without an ID cannot move the cursor, and a page without progress would repeat.
    if (!rows.some((row) => (rowId(row) ?? 0) > after))
      return stop(
        job,
        new ApiException(
          502,
          ApiErrorCode.InvalidResponse,
          'Smotret list page did not pass the cursor',
        ),
      );

    const counts: NonNullable<ImportStep['counts']> = {};
    const failures: SeriesFailure[] = [];
    let entries = 0;
    let cursor = after;

    for (const row of rows) {
      // The next step continues after the last stored series.
      if (signal.aborted || !(await active())) break;

      const id = rowId(row);
      let outcome: CatalogImportOutcome;

      try {
        const stored = await this.store(this.adapter.listRecord(row));
        entries += stored.entries;
        outcome = stored.outcome;
      } catch (error) {
        const failure = await this.seriesFailure(String(id ?? 'unknown'), error);
        failures.push(failure);
        outcome = outcomeOf(failure);
      }

      counts[outcome] = (counts[outcome] ?? 0) + 1;
      cursor = Math.max(cursor, id ?? 0);
    }

    // No row could be stored, so the cursor must not pass them. An identity conflict is not such
    // a failure: its row was valid.
    const processed = Object.values(counts).reduce((total, count) => total + count, 0);

    if (
      rows.length >= MIN_FAILED_PAGE_ROWS &&
      processed &&
      counts[CatalogImportOutcome.Failed] === processed
    ) {
      // An aborted step reads the page again.
      if (processed < rows.length) return keep(job);

      return stop(
        job,
        new ApiException(
          502,
          ApiErrorCode.InvalidResponse,
          'Smotret list page had no usable series',
        ),
      );
    }

    reportSeries(job.jobId, failures);

    return keep(job, {
      cursor: String(cursor),
      progress: { ...next, largest: Math.max(next.largest, cursor) },
      counts,
      entries,
    });
  }

  /** Reads the detail of the next series that misses a description or episodes. */
  private async detailStep(saved: ImportJobContext, signal: AbortSignal): Promise<ImportStep> {
    const progress = saved.progress as unknown as SmotretProgress;
    const batch = progress.batch?.length ? progress.batch : await this.nextIncomplete(saved);
    // Each result keeps the batch, so that a pause or a restart continues with it.
    const job = { ...saved, progress: { ...saved.progress, batch } };
    const [id, ...rest] = batch;

    if (id === undefined) {
      reportSeries(job.jobId, progress.failures);

      return keep(job, { result: ImportStepResult.Done });
    }

    await this.pace.acquire();

    if (signal.aborted) return keep(job);

    const position = {
      cursor: String(id),
      progress: { from: progress.from, largest: progress.largest, batch: rest },
    };

    try {
      const stored = await this.store(await this.adapter.detailRecord(id));
      reportSeries(job.jobId, progress.failures);

      return keep(job, {
        ...position,
        counts: { [stored.outcome]: 1 },
        entries: stored.entries,
      });
    } catch (error) {
      if (refused(error)) {
        reportSeries(job.jobId, progress.failures);

        return stop(job, error);
      }

      if (outage(error)) {
        const failure = error as ApiException;

        if ((progress.attempts ?? 0) < MAX_OUTAGE_ATTEMPTS || progress.skipped)
          return this.pause(job, failure);

        // One series that always fails must not block every import.
        report('warning', 'catalog-import-item-failed', job.jobId, String(id), failure);

        return keep(job, {
          cursor: position.cursor,
          progress: {
            ...job.progress,
            batch: rest,
            attempts: progress.attempts,
            skipped: true,
          },
          counts: { [CatalogImportOutcome.Failed]: 1 },
        });
      }

      return this.failedDetail(job, position, await this.seriesFailure(String(id), error));
    }
  }

  /**
   * Counts a failed series detail. Failures in a row are held back: a success reports each of
   * them, and too many of them stop the job with one report.
   */
  private failedDetail(
    job: ImportJobContext,
    position: { cursor: string; progress: SmotretProgress },
    failure: SeriesFailure,
  ): ImportStep {
    const progress = job.progress as unknown as SmotretProgress;
    const failures = [...(progress.failures ?? []), failure];
    const outcome = outcomeOf(failure);
    const counts: ImportStep['counts'] = { [outcome]: 1 };
    const step = { ...position, progress: { ...position.progress }, counts };

    // A conflict has a valid answer, so it ends the failures in a row.
    if (outcome === CatalogImportOutcome.Conflicts) {
      reportSeries(job.jobId, failures);

      return keep(job, step);
    }

    if (failures.length >= MAX_FAILED_DETAILS)
      return {
        ...stop(
          job,
          new ApiException(
            502,
            ApiErrorCode.InvalidResponse,
            `Smotret failed ${failures.length} series details in a row`,
          ),
        ),
        counts,
      };

    return keep(job, { ...step, progress: { ...position.progress, failures } });
  }

  /**
   * Returns the reason of a failure that concerns one series. Another error, such as a text
   * that PostgreSQL refuses, is such a failure while the database still answers.
   */
  private async seriesFailure(id: string, error: unknown): Promise<SeriesFailure> {
    if (itemFailure(error))
      return { id, status: error.httpStatus, code: error.code, message: error.safeMessage };

    if (error instanceof MutationError)
      return { id, status: 409, code: error.code, message: 'Library entry refresh failed' };

    if (error instanceof ApiException) throw error;

    if (!(await isDatabaseReachable(this.options.database))) throw error;

    return {
      id,
      status: 500,
      code: ApiErrorCode.InternalError,
      message: 'Series could not be stored',
    };
  }

  /** Waits for the provider, or ends the job after too many waits in a row. */
  private pause(job: ImportJobContext, error: ApiException): ImportStep {
    const progress = job.progress as unknown as SmotretProgress;
    const attempts = progress.attempts ?? 0;

    if (attempts >= MAX_OUTAGE_ATTEMPTS) {
      reportSeries(job.jobId, progress.failures);

      return stop(job, error);
    }

    return keep(job, {
      result: ImportStepResult.Pause,
      progress: { ...job.progress, attempts: attempts + 1 },
      delayMs: providerPause(error, attempts)!.delayMs,
    });
  }

  /**
   * Returns the IDs of the next stored series, in ascending order, without a description from
   * Smotret or without episodes. An `en` text of the enrichment job is not a Smotret description. A
   * new-series job reads only the series of its own list phase.
   */
  private async nextIncomplete(job: ImportJobContext): Promise<number[]> {
    const progress = job.progress as unknown as SmotretProgress;
    const last = job.kind === CatalogImportJobKind.NewSeries ? progress.largest : null;
    const rows = await this.options.database.$queryRaw<Array<{ id: string }>>`
      SELECT s."id"::text AS "id"
      FROM (
        SELECT "catalogId",
          CASE WHEN "externalId" ~ '^[0-9]{1,15}$' THEN "externalId"::bigint END AS "id"
        FROM "CatalogReference"
        WHERE "source" = ${PROVIDER}
      ) s
      JOIN "CatalogItem" c ON c."id" = s."catalogId"
      WHERE s."id" > ${Number(job.cursor ?? 0)}::bigint
        AND (${last}::bigint IS NULL OR s."id" <= ${last}::bigint)
        AND (
          ${WITHOUT_PROVIDER_DESCRIPTION}
          OR c."snapshot" ->> 'availableEpisodeCount' IS NULL
        )
      ORDER BY s."id"
      LIMIT ${DETAIL_BATCH}`;

    return rows.map((row) => Number(row.id));
  }

  /**
   * Stores one series through the identity service. The stored other names stay, and the
   * library entries of an existing item get the new snapshot.
   */
  private async store(record: SmotretSeriesRecord): Promise<StoredSeries> {
    const { identity, mutations } = this.options;
    let outcome: CatalogImportOutcome = CatalogImportOutcome.Created;
    const { catalogId } = await identity.observe(
      record.category,
      record.granularity,
      record.snapshot,
      record.alternativeTitles,
      {
        keepNames: true,
        // A rating without a new value keeps its read time, so a repeated import publishes
        // no library entries.
        merge: (stored, incoming) => {
          outcome = stored ? CatalogImportOutcome.Refreshed : CatalogImportOutcome.Created;

          return stored
            ? mergeCatalogSnapshots(stored, {
                ...incoming,
                providerRatings: unchangedRatings(stored, incoming),
              })
            : incoming;
        },
      },
    );

    return {
      outcome,
      entries:
        outcome === CatalogImportOutcome.Created
          ? 0
          : await mutations.refreshCatalogEntries(catalogId),
    };
  }
}
