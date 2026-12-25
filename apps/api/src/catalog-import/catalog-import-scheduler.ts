import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import type { PrismaClient } from '../generated/prisma/client';
import { insertImportJob, isoTime } from './import-job-store';
import type { ImportSource } from './model-import-source';
import type { ImportSchedule } from './models/import-schedule';

/** The scheduler checks the jobs each minute. */
const CHECK_MS = 60_000;

/** The most recent and the next start time of the schedule. */
interface ScheduleSlot {
  /** The UTC date of the most recent start time. */
  date: string;
  /** The next start time in epoch milliseconds. */
  next: number;
}

/** Names the scheduled import job of a provider in `CatalogScheduledRun`. */
export function scheduledImportJob(provider: string): string {
  return `import:${provider}`;
}

/**
 * Starts the daily import job of each provider. A start that a server stop missed runs at the
 * next check, one time for all missed days. The start time passes without a job when the provider
 * has an active job or its condition fails. Then the next day tries again.
 */
export class CatalogImportScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly database: PrismaClient,
    private readonly sources: ImportSource[],
    private readonly schedule: ImportSchedule,
    private readonly polling: boolean,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.polling || !this.schedule.enabled || this.timer) return;

    this.timer = setInterval(() => void this.tick(), CHECK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);

    this.timer = null;
  }

  /** Returns the next scheduled start of a provider, or null when the schedule starts no job. */
  async nextRunAt(provider: string): Promise<string | null> {
    const source = this.sources.find((item) => item.provider === provider);

    if (!this.schedule.enabled || !source?.available() || !(await source.scheduledKind()))
      return null;

    return isoTime((await this.slot()).next);
  }

  /** Starts the jobs that are due. Reports failures; never rejects. */
  async tick(): Promise<void> {
    if (!this.schedule.enabled) return;

    for (const source of this.sources) {
      try {
        if (source.available()) await this.check(source);
      } catch (error) {
        // The next check tries again.
        Sentry.captureException(error);
      }
    }
  }

  /** Starts the job of one provider when no instance handled the most recent start time. */
  private async check(source: ImportSource): Promise<void> {
    const job = scheduledImportJob(source.provider);
    const { date } = await this.slot();
    const handled = await this.database.catalogScheduledRun.findUnique({
      where: { job_date: { job, date } },
      select: { job: true },
    });

    if (handled) return;

    const kind = await source.scheduledKind();
    const position = kind ? await source.start(kind) : null;

    // One transaction: a failure between the two writes must not lose the start of this day.
    await this.database.$transaction(async (transaction) => {
      const taken = await transaction.$executeRaw`
        INSERT INTO "CatalogScheduledRun" ("job", "date") VALUES (${job}, ${date})
        ON CONFLICT DO NOTHING`;

      if (taken && kind && position)
        await insertImportJob(transaction, source.provider, kind, position);
    });
  }

  /** Computes the start times around the database time. */
  private async slot(): Promise<ScheduleSlot> {
    const { hourUtc, minuteUtc } = this.schedule;
    const [slot] = await this.database.$queryRaw<[ScheduleSlot]>`
      SELECT to_char(s."last", 'YYYY-MM-DD') AS "date",
        (EXTRACT(EPOCH FROM (s."last" + interval '1 day') AT TIME ZONE 'UTC') * 1000)::float8
          AS "next"
      FROM (
        SELECT date_trunc('day', now() AT TIME ZONE 'UTC' - t."time") + t."time" AS "last"
        FROM (SELECT ${hourUtc * 60 + minuteUtc} * interval '1 minute' AS "time") t
      ) s`;

    return slot;
  }
}
