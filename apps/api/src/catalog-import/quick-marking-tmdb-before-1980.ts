import { QuickMarkingJobKind, QuickMarkingOutcome } from '@filecab/contracts';
import {
  TMDB_MAX_DISCOVER_PAGES,
  TMDB_PROVIDER,
  TmdbKind,
  type TmdbDiscoverRow,
} from '../catalog/tmdb.models';
import type { QuickMarkingJobRunner } from '../mark-queue/quick-marking-job-runner';
import {
  QUICK_MARKING_TMDB_DISABLED_REASON,
  readQuickMarkingTitles,
  requireTmdbApi,
  type QuickMarkingTmdbContext,
} from './quick-marking-tmdb-context';
import { CatalogImportEntryState } from './models/catalog-import-entry-state';
import { TMDB_KIND_CATEGORIES } from './models/tmdb-import';
import { TmdbImportQueue } from './tmdb-import-queue';

/** The last day before the years of the TMDB import. */
const LAST_DAY = '1979-12-31';

/** The discover queries of the well-known older titles. */
const QUERIES: ReadonlyArray<{ kind: TmdbKind; minVotes: number; originalLanguage?: string }> = [
  { kind: TmdbKind.Movie, minVotes: 100 },
  { kind: TmdbKind.Movie, minVotes: 20, originalLanguage: 'ru' },
  { kind: TmdbKind.Tv, minVotes: 50 },
  { kind: TmdbKind.Tv, minVotes: 5, originalLanguage: 'ru' },
];

/** These queue states need no further read. */
const FINISHED_STATES = [
  CatalogImportEntryState.Imported,
  CatalogImportEntryState.Skipped,
  CatalogImportEntryState.Missing,
];

/** The durable position: the discover page, then the titles that wait for a detail read. */
interface Before1980Progress {
  /** The index of the discover query. */
  query?: number;
  /** The last page of that query that was read. */
  page?: number;
  /** Titles to read. Absent until discover is complete. */
  ids?: string[];
}

/**
 * The one-time import of titles before 1980. It puts them into the import queue with
 * `outsideLimits`, then reads their details.
 */
export class QuickMarkingTmdbBefore1980Job implements QuickMarkingJobRunner {
  readonly job = QuickMarkingJobKind.TmdbBefore1980;

  constructor(private readonly context: QuickMarkingTmdbContext) {}

  async canStart(): Promise<string | null> {
    return this.context.api ? null : QUICK_MARKING_TMDB_DISABLED_REASON;
  }

  async run(jobId: string, signal: AbortSignal): Promise<void> {
    const { store } = this.context;
    let progress = (await store.position(jobId)).progress as Before1980Progress;
    const save = async (next: Before1980Progress) => {
      progress = next;
      await store.savePosition(jobId, { cursor: null, progress: { ...next } });
    };

    while (!progress.ids) {
      if (signal.aborted || !(await store.isRunning(jobId))) return;

      await this.discover(jobId, progress, save);
    }

    await readQuickMarkingTitles(this.context, jobId, progress.ids, signal, (ids) => save({ ids }));
  }

  /** Reads one discover page. After the last one, it plans the titles to read. */
  private async discover(
    jobId: string,
    { query = 0, page = 0 }: Before1980Progress,
    save: (next: Before1980Progress) => Promise<void>,
  ): Promise<void> {
    const current = QUERIES[query];

    if (!current) return save({ ids: await this.pendingIds() });

    const found = await requireTmdbApi(this.context).votesPage({
      ...current,
      to: LAST_DAY,
      page: page + 1,
    });
    await this.add(current.kind, found.rows);
    await this.context.store.addCounts(jobId, { [QuickMarkingOutcome.Requests]: 1 });
    const done =
      !found.rows.length || found.page >= Math.min(found.totalPages, TMDB_MAX_DISCOVER_PAGES);

    await save(done ? { query: query + 1, page: 0 } : { query, page: found.page });
  }

  /** Puts the titles of a page into the import queue, outside the import limits. */
  private async add(kind: TmdbKind, rows: TmdbDiscoverRow[]): Promise<void> {
    if (!rows.length) return;

    const { database } = this.context;

    await database.$transaction(async (transaction) => {
      await new TmdbImportQueue(database).add(transaction, TMDB_KIND_CATEGORIES[kind], rows);
      await transaction.catalogImportEntry.updateMany({
        where: { source: TMDB_PROVIDER, externalId: { in: rows.map((row) => row.id) } },
        data: { outsideLimits: true },
      });
    });
  }

  /** Returns the titles outside the limits without a result, most popular first. */
  private async pendingIds(): Promise<string[]> {
    const entries = await this.context.database.catalogImportEntry.findMany({
      where: {
        source: TMDB_PROVIDER,
        outsideLimits: true,
        state: { notIn: FINISHED_STATES },
      },
      select: { externalId: true },
      orderBy: [{ popularity: 'desc' }, { externalId: 'asc' }],
    });

    return entries.map((entry) => entry.externalId);
  }
}
