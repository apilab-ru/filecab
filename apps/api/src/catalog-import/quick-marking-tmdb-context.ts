import { ApiErrorCode, CatalogImportOutcome, QuickMarkingOutcome } from '@filecab/contracts';
import type { TmdbAdapter } from '../catalog/tmdb.adapter';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import type { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import { TmdbImportQueue } from './tmdb-import-queue';
import { TmdbTitleReader } from './tmdb-title-reader';

/** The reason that a TMDB quick marking job cannot start without TMDB. */
export const QUICK_MARKING_TMDB_DISABLED_REASON = 'TMDB is not enabled';

/** One detail batch has the titles of about 10 seconds. Then the job saves its position. */
const BATCH_SECONDS = 10;

/** The job outcome of each import outcome. */
const OUTCOMES: Readonly<Record<CatalogImportOutcome, QuickMarkingOutcome>> = {
  [CatalogImportOutcome.Created]: QuickMarkingOutcome.Created,
  [CatalogImportOutcome.MatchedKinopoisk]: QuickMarkingOutcome.Updated,
  [CatalogImportOutcome.Refreshed]: QuickMarkingOutcome.Updated,
  [CatalogImportOutcome.SkippedAnime]: QuickMarkingOutcome.Skipped,
  [CatalogImportOutcome.UpstreamMissing]: QuickMarkingOutcome.Missing,
  [CatalogImportOutcome.Conflicts]: QuickMarkingOutcome.Failed,
  [CatalogImportOutcome.Failed]: QuickMarkingOutcome.Failed,
};

/** The operations of the TMDB adapter that the quick marking jobs use. */
export type QuickMarkingTmdbApi = Pick<TmdbAdapter, 'votesPage' | 'readTitle'>;

/** The services of the TMDB quick marking jobs. `api` is null when TMDB is off. */
export interface QuickMarkingTmdbContext {
  store: QuickMarkingJobStore;
  database: PrismaClient;
  api: QuickMarkingTmdbApi | null;
  perSecond: number;
}

/**
 * Returns the TMDB operations. A job that was queued before TMDB was turned off fails at once: the
 * error is not a provider outage, so the job does not pause.
 */
export function requireTmdbApi({ api }: QuickMarkingTmdbContext): QuickMarkingTmdbApi {
  if (!api) throw new ApiException(409, ApiErrorCode.Conflict, QUICK_MARKING_TMDB_DISABLED_REASON);

  return api;
}

/**
 * Reads the details of the titles in batches. `save` stores the titles that are left, so that a
 * restart continues with them. A provider limit is thrown when a batch finished no title.
 */
export async function readQuickMarkingTitles(
  context: QuickMarkingTmdbContext,
  jobId: string,
  ids: string[],
  signal: AbortSignal,
  save: (left: string[]) => Promise<void>,
): Promise<void> {
  const { store, database, perSecond } = context;
  const reader = new TmdbTitleReader(
    database,
    requireTmdbApi(context),
    new TmdbImportQueue(database),
    perSecond,
  );
  const size = perSecond * BATCH_SECONDS;
  let left = ids;

  while (left.length && !signal.aborted) {
    const batch = left.slice(0, size);
    const { counts, entries, unfinished } = await reader.read(jobId, batch, signal, () =>
      store.isRunning(jobId),
    );
    left = [...unfinished, ...left.slice(batch.length)];
    const added: Partial<Record<QuickMarkingOutcome, number>> = {
      [QuickMarkingOutcome.Requests]: batch.length - unfinished.length,
    };

    for (const [outcome, count] of Object.entries(counts)) {
      const key = OUTCOMES[outcome as CatalogImportOutcome];
      added[key] = (added[key] ?? 0) + count;
    }

    await store.addCounts(jobId, added, entries);
    await save(left);

    if (!(await store.isRunning(jobId))) return;
  }
}
