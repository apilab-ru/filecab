import {
  Category,
  QuickMarkingJobKind,
  QuickMarkingJobState,
  type QuickMarkingJob,
} from '@filecab/contracts';
import type { PrismaClient } from '../generated/prisma/client';
import type { QuickMarkingJobRunner } from './quick-marking-job-runner';
import type { QuickMarkingScheduler } from './quick-marking-scheduler';
import { loadQueueCandidates, type QueueBuildStore } from './queue-build-store';
import { buildCategoryQueue } from './queue-ranking';

/** The categories of the base queues, in the build order. */
const MARK_QUEUE_CATEGORIES: readonly Category[] = Object.values(Category);

/** The categories that need a succeeded TMDB detail pass before their first build. */
const MARK_QUEUE_TMDB_CATEGORIES: ReadonlySet<Category> = new Set([Category.Films, Category.Tv]);

/**
 * Builds the base queues of all categories under the job ID. A successful build becomes the
 * current queue. A failed or stopped build deletes its own rows, so the last queue stays. A
 * restarted build starts again, because the build makes no provider requests. Before the first
 * succeeded TMDB detail pass, the build has only anime.
 */
export class QueueBuildRunner implements QuickMarkingJobRunner {
  readonly job = QuickMarkingJobKind.QueueBuild;
  /**
   * The Shikimori job changes the viewer counts and the franchises of anime. The first build with
   * films and TV series needs the TMDB detail pass.
   */
  readonly after = [QuickMarkingJobKind.Shikimori, QuickMarkingJobKind.TmdbDetails];

  constructor(
    private readonly database: PrismaClient,
    private readonly builds: QueueBuildStore,
    private readonly scheduler: QuickMarkingScheduler | null,
  ) {}

  nextRunAt(): Date | null {
    return this.scheduler?.nextRunAt() ?? null;
  }

  async run(jobId: string, signal: AbortSignal): Promise<void> {
    // Rows of an earlier claim of this job, for example before a restart.
    await this.builds.discard(jobId);

    try {
      const counts: QuickMarkingJob['counts'] = {};
      const tmdbReady = await this.tmdbDetailsSucceeded();

      for (const category of MARK_QUEUE_CATEGORIES) {
        if (signal.aborted) break;

        if (!tmdbReady && MARK_QUEUE_TMDB_CATEGORIES.has(category)) continue;

        const tiles = buildCategoryQueue(
          category,
          await loadQueueCandidates(this.database, category),
        );

        // Another process has the job now. The run fails, so it never succeeds with partial rows.
        if (!(await this.builds.write(jobId, tiles)))
          throw new Error('The queue build lost its job');

        counts[category] = tiles.length;
      }

      if (signal.aborted || !(await this.builds.publish(jobId, counts)))
        await this.builds.discard(jobId);
    } catch (error) {
      await this.builds.discard(jobId).catch(() => undefined);

      throw error;
    }
  }

  /** Tells whether the TMDB detail pass succeeded at least one time. */
  private async tmdbDetailsSucceeded(): Promise<boolean> {
    const job = await this.database.quickMarkingJob.findFirst({
      where: { job: QuickMarkingJobKind.TmdbDetails, state: QuickMarkingJobState.Succeeded },
      select: { id: true },
    });

    return job !== null;
  }
}
