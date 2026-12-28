import type { QuickMarkingJobKind } from '@filecab/contracts';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import type { QuickMarkingJobDispatcher } from './quick-marking-job-dispatcher';
import { insertQuickMarkingJob, type QuickMarkingJobStore } from './quick-marking-job-store';

/** The scheduler checks the start time each minute. */
const QUICK_MARKING_SCHEDULE_CHECK_MS = 60_000;

const MINUTE_MS = 60_000;

const DAY_MS = 24 * 60 * MINUTE_MS;

/** How often a scheduled quick marking job starts. A weekly job starts on Monday. */
export enum QuickMarkingSchedulePeriod {
  Day = 'day',
  Week = 'week',
}

/** The length of each period in milliseconds. */
const QUICK_MARKING_PERIOD_MS: Record<QuickMarkingSchedulePeriod, number> = {
  [QuickMarkingSchedulePeriod.Day]: DAY_MS,
  [QuickMarkingSchedulePeriod.Week]: 7 * DAY_MS,
};

/** The start time of a scheduled quick marking job. */
export interface QuickMarkingSchedule {
  job: QuickMarkingJobKind;
  period: QuickMarkingSchedulePeriod;
  hourUtc: number;
  minuteUtc: number;
  /** False starts no job and reports no next start. */
  enabled: boolean;
}

/** Names a scheduled quick marking job in `CatalogScheduledRun`. */
export function scheduledQuickMarkingJob(job: QuickMarkingJobKind): string {
  return `quick-marking:${job}`;
}

/**
 * Returns the first start time after a time, in process time. 1970-01-05 was a Monday, so a
 * weekly period counts from it.
 */
export function nextQuickMarkingStart(schedule: QuickMarkingSchedule, now: number): Date {
  const length = QUICK_MARKING_PERIOD_MS[schedule.period];
  const offset =
    (schedule.period === QuickMarkingSchedulePeriod.Week ? 4 * DAY_MS : 0) +
    (schedule.hourUtc * 60 + schedule.minuteUtc) * MINUTE_MS;
  const last = Math.floor((now - offset) / length) * length + offset;

  return new Date(last + length);
}

/**
 * Starts a quick marking job at each start time. A start that a server stop missed runs at the
 * next check, one time for all missed starts. When the last job is still active, the start
 * keeps it and starts no other job. `CatalogScheduledRun` lets one instance handle each start.
 * Other runners can use it for their own schedule.
 */
export class QuickMarkingScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly database: PrismaClient,
    /** The job store, for the start conditions of a subclass. */
    protected readonly store: QuickMarkingJobStore,
    private readonly dispatcher: QuickMarkingJobDispatcher,
    private readonly schedule: QuickMarkingSchedule,
    private readonly polling: boolean,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.polling || !this.schedule.enabled || this.timer) return;

    this.timer = setInterval(() => void this.tick(), QUICK_MARKING_SCHEDULE_CHECK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);

    this.timer = null;
  }

  /** Returns the next start time, or null when the schedule is off. */
  nextRunAt(): Date | null {
    if (!this.schedule.enabled) return null;

    return nextQuickMarkingStart(this.schedule, Date.now());
  }

  /** Starts the job when no instance handled the most recent start time. Never rejects. */
  async tick(): Promise<void> {
    if (!this.schedule.enabled) return;

    try {
      await this.check();
    } catch (error) {
      // The next check tries again.
      Sentry.captureException(error);
    }
  }

  /**
   * Records the start and adds the job in one transaction, so only one instance handles a start,
   * and a failed job insert leaves no record. An active job stays, and the start adds no other.
   */
  private async check(): Promise<void> {
    const job = scheduledQuickMarkingJob(this.schedule.job);
    const date = await this.lastStartDate();
    const added = await this.database.$transaction(async (transaction) => {
      const taken = await transaction.$executeRaw`
        INSERT INTO "CatalogScheduledRun" ("job", "date") VALUES (${job}, ${date})
        ON CONFLICT DO NOTHING`;

      return taken > 0 && (await insertQuickMarkingJob(transaction, this.schedule.job)) > 0;
    });

    if (added) this.dispatcher.wake();
  }

  /** Returns the UTC date of the most recent start time, from the database time. */
  private async lastStartDate(): Promise<string> {
    const { hourUtc, minuteUtc, period } = this.schedule;
    const unit = Prisma.raw(`'${period}'`);
    const [row] = await this.database.$queryRaw<[{ date: string }]>`
      SELECT to_char(date_trunc(${unit}, now() AT TIME ZONE 'UTC' - t."time") + t."time",
        'YYYY-MM-DD') AS "date"
      FROM (SELECT ${hourUtc * 60 + minuteUtc} * interval '1 minute' AS "time") t`;

    return row.date;
  }
}
