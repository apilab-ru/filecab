import { CatalogImportPhase } from '@filecab/contracts';
import { TmdbKind } from '../catalog/tmdb.models';
import {
  ImportStepResult,
  type ImportJobActive,
  type ImportJobContext,
  type ImportPosition,
  type ImportStep,
} from './model-import-source';
import { CatalogImportEntryState } from './models/catalog-import-entry-state';
import { TMDB_KIND_CATEGORIES, type TmdbJobPlan, type TmdbQueuedTitle } from './models/tmdb-import';
import type { TmdbDiscovery } from './tmdb-discovery';
import type { TmdbImportQueue } from './tmdb-import-queue';
import type { TmdbTitleReader } from './tmdb-title-reader';

const KINDS = Object.values(TmdbKind);

/** One detail step reads the titles of about 10 seconds. Then the runner saves the counts. */
const STEP_SECONDS = 10;

/** The numbers that control the first scan. */
export interface TmdbFirstScanLimits {
  /** The import stops at this many stored titles of each kind. */
  titles: Readonly<Record<TmdbKind, number>>;
  perSecond: number;
}

/** Builds the position of a phase. The queue and the discover position are the real cursor. */
function position(phase: CatalogImportPhase): ImportPosition {
  return { phase, cursor: null, progress: {} };
}

/**
 * The first TMDB scan: discover fills the queue with the most popular titles of all years, then
 * the details are read in popularity order. Rejected titles do not count for the limits, so the
 * scan returns to discover when it needs more titles. A new job continues a stopped scan.
 */
export class TmdbFirstScan implements TmdbJobPlan {
  constructor(
    private readonly queue: TmdbImportQueue,
    private readonly discovery: TmdbDiscovery,
    private readonly reader: TmdbTitleReader,
    private readonly limits: TmdbFirstScanLimits,
  ) {}

  async start(): Promise<ImportPosition> {
    await this.queue.retryFailed();

    return position(CatalogImportPhase.Discover);
  }

  async step(
    job: ImportJobContext,
    signal: AbortSignal,
    active: ImportJobActive,
  ): Promise<ImportStep> {
    if (job.phase === CatalogImportPhase.Detail) return this.detailStep(job.jobId, signal, active);

    return this.discoverStep(signal);
  }

  /** Reads the next discover pages of the first kind that has too few titles in the queue. */
  private async discoverStep(signal: AbortSignal): Promise<ImportStep> {
    for (const kind of KINDS) {
      const missing = await this.missing(kind);

      if (missing <= 0) continue;

      const { complete, exhausted } = await this.discovery.reach(kind);

      if (exhausted) continue;

      const ready =
        complete === null
          ? 0
          : await this.queue.count(
              TMDB_KIND_CATEGORIES[kind],
              CatalogImportEntryState.Pending,
              complete,
            );

      if (ready >= missing) continue;

      await this.discovery.read(kind, signal);

      return { ...position(CatalogImportPhase.Discover), result: ImportStepResult.Continue };
    }

    return { ...position(CatalogImportPhase.Detail), result: ImportStepResult.Continue };
  }

  /** Reads the details of the most popular titles of both kinds. */
  private async detailStep(
    jobId: string,
    signal: AbortSignal,
    active: ImportJobActive,
  ): Promise<ImportStep> {
    const batch = this.limits.perSecond * STEP_SECONDS;
    const titles: TmdbQueuedTitle[] = [];
    let needsPages = false;

    for (const kind of KINDS) {
      const missing = await this.missing(kind);

      if (missing <= 0) continue;

      const { complete, exhausted } = await this.discovery.reach(kind);
      const found =
        complete === null
          ? []
          : await this.queue.next(TMDB_KIND_CATEGORIES[kind], complete, Math.min(batch, missing));
      titles.push(...found);
      needsPages ||= !found.length && !exhausted;
    }

    if (!titles.length)
      return needsPages
        ? { ...position(CatalogImportPhase.Discover), result: ImportStepResult.Continue }
        : { ...position(CatalogImportPhase.Detail), result: ImportStepResult.Done };

    const ids = titles
      .sort((first, second) => second.popularity - first.popularity)
      .slice(0, batch)
      .map((title) => title.externalId);

    const { counts, entries } = await this.reader.read(jobId, ids, signal, active);

    return {
      ...position(CatalogImportPhase.Detail),
      result: ImportStepResult.Continue,
      counts,
      entries,
    };
  }

  /** Returns how many titles of a kind the import can still store. */
  private async missing(kind: TmdbKind): Promise<number> {
    const stored = await this.queue.count(
      TMDB_KIND_CATEGORIES[kind],
      CatalogImportEntryState.Imported,
    );

    return this.limits.titles[kind] - stored;
  }
}
