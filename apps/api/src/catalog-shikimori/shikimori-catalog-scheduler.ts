import { QuickMarkingJobKind, QuickMarkingJobState } from '@filecab/contracts';
import type { PrismaClient } from '../generated/prisma/client';
import type { QuickMarkingJobDispatcher } from '../mark-queue/quick-marking-job-dispatcher';
import type { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import {
  QuickMarkingSchedulePeriod,
  QuickMarkingScheduler,
} from '../mark-queue/quick-marking-scheduler';
import { SHIKIMORI_CATALOG_DENIED_REASON } from './shikimori-catalog-store';

/** The weekly start of the Shikimori job: Monday at 03:00 UTC. */
const SHIKIMORI_CATALOG_START = { hourUtc: 3, minuteUtc: 0 };

/**
 * Starts the Shikimori job each Monday at 03:00 UTC. After HTTP 403, it starts no job until an
 * operator starts one. See specs/quick-marking.md#shikimori-job.
 */
export class ShikimoriCatalogScheduler extends QuickMarkingScheduler {
  constructor(
    database: PrismaClient,
    private readonly jobs: QuickMarkingJobStore,
    dispatcher: QuickMarkingJobDispatcher,
    enabled: boolean,
    polling: boolean,
  ) {
    super(
      database,
      jobs,
      dispatcher,
      {
        job: QuickMarkingJobKind.Shikimori,
        period: QuickMarkingSchedulePeriod.Week,
        ...SHIKIMORI_CATALOG_START,
        enabled,
      },
      polling,
    );
  }

  /** Skips the start while the latest job is the one that Shikimori stopped. Never rejects. */
  override async tick(): Promise<void> {
    if (await shikimoriDenied(this.jobs).catch(() => true)) return;

    await super.tick();
  }
}

/** Tells whether Shikimori stopped the latest job with HTTP 403. */
export async function shikimoriDenied(jobs: QuickMarkingJobStore): Promise<boolean> {
  const latest = await jobs.latest(QuickMarkingJobKind.Shikimori);

  return (
    latest?.state === QuickMarkingJobState.Failed &&
    latest.error === SHIKIMORI_CATALOG_DENIED_REASON
  );
}
