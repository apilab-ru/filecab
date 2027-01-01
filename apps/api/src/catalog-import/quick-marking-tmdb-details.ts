import { Category, QuickMarkingJobKind, QuickMarkingJobState } from '@filecab/contracts';
import { TMDB_PROVIDER } from '../catalog/tmdb.models';
import type { QuickMarkingJobRunner } from '../mark-queue/quick-marking-job-runner';
import {
  QUICK_MARKING_TMDB_DISABLED_REASON,
  readQuickMarkingTitles,
  type QuickMarkingTmdbContext,
} from './quick-marking-tmdb-context';
import { buildCategoryQueue } from '../mark-queue/queue-ranking';
import { loadQueueCandidates } from '../mark-queue/queue-build-store';
import { REFRESHED_REFERENCE } from './tmdb-import-queue';

/** The categories of the queue titles that TMDB supplies. */
const TMDB_QUEUE_CATEGORIES = [Category.Films, Category.Tv];

/**
 * The one-time detail pass of the queue titles. It selects them with the ranking of the queue
 * build, then reads each detail, which stores the feature fields.
 */
export class QuickMarkingTmdbDetailsJob implements QuickMarkingJobRunner {
  readonly job = QuickMarkingJobKind.TmdbDetails;

  constructor(private readonly context: QuickMarkingTmdbContext) {}

  async canStart(): Promise<string | null> {
    if (!this.context.api) return QUICK_MARKING_TMDB_DISABLED_REASON;

    const votes = await this.context.store.latest(QuickMarkingJobKind.TmdbVotes);

    return votes?.state === QuickMarkingJobState.Succeeded ? null : 'Run the TMDB vote pass first';
  }

  async run(jobId: string, signal: AbortSignal): Promise<void> {
    const { store } = this.context;
    const { progress } = await store.position(jobId);
    const save = (ids: string[]) => store.savePosition(jobId, { cursor: null, progress: { ids } });
    let ids = (progress as { ids?: string[] }).ids;

    if (!ids) {
      ids = [];

      for (const category of TMDB_QUEUE_CATEGORIES) ids.push(...(await this.queueTitles(category)));

      await save(ids);
    }

    await readQuickMarkingTitles(this.context, jobId, ids, signal, save);
  }

  /**
   * Returns one TMDB reference of each title of the base queue, in the order of the queue. A title
   * without a reference that TMDB still has is left out.
   */
  private async queueTitles(category: Category): Promise<string[]> {
    const { database } = this.context;
    const tiles = buildCategoryQueue(category, await loadQueueCandidates(database, category));
    const catalogIds = tiles.map((tile) => tile.catalogId);
    const rows = await database.$queryRaw<Array<{ externalId: string }>>`
      SELECT r."externalId"
      FROM unnest(${catalogIds}::uuid[]) WITH ORDINALITY AS q("id", "rank")
      JOIN "CatalogItem" c ON c."id" = q."id" AND NOT c."upstreamMissing"
      JOIN LATERAL (
        SELECT r."externalId" FROM "CatalogReference" r
        WHERE r."catalogId" = c."id" AND r."source" = ${TMDB_PROVIDER}
          AND ${REFRESHED_REFERENCE}
        ORDER BY r."externalId" LIMIT 1
      ) r ON true
      ORDER BY q."rank"`;

    return rows.map((row) => row.externalId);
  }
}
