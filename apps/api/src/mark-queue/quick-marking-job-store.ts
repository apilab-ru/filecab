import {
  QuickMarkingJobState,
  type QuickMarkingJob,
  type QuickMarkingJobKind,
} from '@filecab/contracts';
import { randomUUID } from 'node:crypto';
import { isoTime } from '../catalog-import/import-job-store';
import { cancelJob, claimJob, type JobTable } from '../durable-job/job-lease';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { QuickMarkingLease } from './quick-marking-lease';

/** A quick marking job that this process claimed. */
export interface ClaimedQuickMarkingJob {
  id: string;
  pauses: number;
}

/** A claimed job with the lease of this process. */
export interface ClaimedQuickMarkingJobLease {
  job: ClaimedQuickMarkingJob;
  lease: QuickMarkingLease;
}

/** A Prisma client or transaction that can add a job. */
type JobDatabase = Pick<Prisma.TransactionClient, '$executeRaw'>;

/** The saved position of a job. The runner owns the shape of `progress`. */
export interface QuickMarkingJobPosition {
  cursor: string | null;
  progress: Prisma.JsonValue;
}

/** The lock writes only the state. The store writes counts and positions on their own. */
const QUICK_MARKING_JOBS: JobTable<never> = {
  name: Prisma.sql`"QuickMarkingJob"`,
  claimed: Prisma.sql`"id", "pauses"`,
  progressColumns: () => [],
};

/** A stored job for the operator status. SQL converts the times to epoch milliseconds. */
interface QuickMarkingJobRow extends Omit<
  QuickMarkingJob,
  'resumeAt' | 'createdAt' | 'finishedAt' | 'jobId'
> {
  id: string;
  resumeAt: number | null;
  createdAt: number;
  finishedAt: number | null;
}

/**
 * A job row that still takes the results of its runner: a stopped job ends its current record.
 * `owned` is the lease condition of this claim.
 */
function writable(owned: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`${owned} AND "state" IN ('running', 'cancelled')`;
}

/**
 * Adds a queued job unless one of the same `job` value is active. Returns the number of added
 * jobs. A scheduler can run it in its own transaction.
 */
export function insertQuickMarkingJob(
  database: JobDatabase,
  job: QuickMarkingJobKind,
): Promise<number> {
  return database.$executeRaw`
    INSERT INTO "QuickMarkingJob" ("id", "job", "state")
    VALUES (${randomUUID()}::uuid, ${job}, ${QuickMarkingJobState.Queued})
    ON CONFLICT ("job") WHERE "state" IN ('queued', 'running') DO NOTHING`;
}

/**
 * The durable quick marking jobs. One job of each `job` value can be queued or running. The store
 * keeps the leases of the jobs that this process claimed. A runner write needs the lease of its
 * job, so a process that lost the job changes nothing.
 */
export class QuickMarkingJobStore {
  private readonly leases = new Map<string, QuickMarkingLease>();

  constructor(private readonly database: PrismaClient) {}

  /** Adds a queued job, or keeps the active one. Returns the latest job of the `job` value. */
  async create(job: QuickMarkingJobKind): Promise<QuickMarkingJob> {
    await insertQuickMarkingJob(this.database, job);

    return (await this.latest(job))!;
  }

  /**
   * Adds a queued job when a job of an `after` value succeeded after the latest `job` was added.
   * The stored times decide, so a restart or an active job only delays the start. Equal times add a
   * job, because that job could start before the result was saved.
   */
  async createAfter(
    job: QuickMarkingJobKind,
    after: readonly QuickMarkingJobKind[],
  ): Promise<void> {
    await this.database.$executeRaw`
      INSERT INTO "QuickMarkingJob" ("id", "job", "state")
      SELECT ${randomUUID()}::uuid, ${job}, ${QuickMarkingJobState.Queued}
      WHERE EXISTS (
        SELECT 1 FROM "QuickMarkingJob" source
        WHERE source."job" = ANY(${[...after]}::text[]) AND source."state" = ${QuickMarkingJobState.Succeeded}
          AND NOT EXISTS (
            SELECT 1 FROM "QuickMarkingJob" latest
            WHERE latest."job" = ${job} AND latest."createdAt" > source."finishedAt"))
      ON CONFLICT ("job") WHERE "state" IN ('queued', 'running') DO NOTHING`;
  }

  /** Returns the latest job of a `job` value, or null. */
  async latest(job: QuickMarkingJobKind): Promise<QuickMarkingJob | null> {
    const [row] = await this.database.$queryRaw<QuickMarkingJobRow[]>`
      SELECT "id", "job", "state", "counts", "entries", "pauses", "error",
        CASE WHEN "state" = 'queued' AND "runAfter" > now()
          THEN (EXTRACT(EPOCH FROM "runAfter") * 1000)::float8 END AS "resumeAt",
        (EXTRACT(EPOCH FROM "createdAt") * 1000)::float8 AS "createdAt",
        (EXTRACT(EPOCH FROM "finishedAt") * 1000)::float8 AS "finishedAt"
      FROM "QuickMarkingJob" j
      WHERE "job" = ${job}
      ORDER BY j."createdAt" DESC
      LIMIT 1`;

    if (!row) return null;

    const { id, resumeAt, createdAt, finishedAt, ...values } = row;

    return {
      jobId: id,
      ...values,
      resumeAt: isoTime(resumeAt),
      createdAt: new Date(createdAt).toISOString(),
      finishedAt: isoTime(finishedAt),
    };
  }

  /**
   * Claims the ready job of a `job` value, or its running job with an expired lock. The lease
   * renews the lock and finishes the job.
   */
  async claim(job: QuickMarkingJobKind): Promise<ClaimedQuickMarkingJobLease | null> {
    const claimed = await claimJob<ClaimedQuickMarkingJob & { lock: number }, never>(
      this.database,
      QUICK_MARKING_JOBS,
      Prisma.sql`"job" = ${job}`,
    );

    if (!claimed) return null;

    const { id, pauses, lock } = claimed.job;
    const lease = new QuickMarkingLease(this.database, id, lock);
    this.leases.set(id, lease);

    return { job: { id, pauses }, lease };
  }

  /** Forgets the lease of a job after its run in this process. */
  release(jobId: string): void {
    this.leases.delete(jobId);
  }

  /**
   * Runs a task with the lease condition of a job that this process claimed. Returns null without
   * a lease in this process. The task must check that its writes changed the job row.
   */
  async owned<T>(jobId: string, task: (owned: Prisma.Sql) => Promise<T>): Promise<T | null> {
    const lease = this.leases.get(jobId);

    return lease ? lease.exclusive(task) : null;
  }

  /** Cancels the active job of a `job` value. Returns false without an active job. */
  async requestStop(job: QuickMarkingJobKind): Promise<boolean> {
    return (await cancelJob(this.database, QUICK_MARKING_JOBS, Prisma.sql`"job" = ${job}`)) > 0;
  }

  /**
   * Tells whether a job is still running under the claim of this process, for example before a
   * new record. False after a stop or when another process has the job.
   */
  async isRunning(jobId: string): Promise<boolean> {
    const running = await this.owned(jobId, async (owned) => {
      const rows = await this.database.$queryRaw<unknown[]>`
        SELECT 1 FROM "QuickMarkingJob" WHERE ${owned} AND "state" = 'running'`;

      return rows.length > 0;
    });

    return running ?? false;
  }

  /** Returns the saved position and the number of provider waits of a job. */
  async position(jobId: string): Promise<QuickMarkingJobPosition & { pauses: number }> {
    const [row] = await this.database.$queryRaw<
      Array<QuickMarkingJobPosition & { pauses: number }>
    >`
      SELECT "cursor", "progress", "pauses" FROM "QuickMarkingJob" WHERE "id" = ${jobId}::uuid`;

    return row!;
  }

  /** Saves where a restarted job continues. */
  async savePosition(jobId: string, { cursor, progress }: QuickMarkingJobPosition): Promise<void> {
    await this.owned(
      jobId,
      (owned) => this.database.$executeRaw`
        UPDATE "QuickMarkingJob"
        SET "cursor" = ${cursor}, "progress" = ${JSON.stringify(progress)}::jsonb
        WHERE ${writable(owned)}`,
    );
  }

  /** Adds counts, and library entries with a new snapshot, to a job. */
  async addCounts(jobId: string, counts: QuickMarkingJob['counts'], entries = 0): Promise<void> {
    await this.owned(
      jobId,
      (owned) => this.database.$executeRaw`
      UPDATE "QuickMarkingJob"
      SET "counts" = "counts" || COALESCE((
          SELECT jsonb_object_agg(added.key,
            COALESCE(("counts" ->> added.key)::bigint, 0) + added.value::bigint)
          FROM jsonb_each_text(${JSON.stringify(counts)}::jsonb) AS added
        ), '{}'::jsonb),
        "entries" = "entries" + ${entries}
      WHERE ${writable(owned)}`,
    );
  }

  /** Returns a running job to the queue for a provider wait. A stopped job stays stopped. */
  async pause(jobId: string, delayMs: number): Promise<void> {
    await this.owned(
      jobId,
      (owned) => this.database.$executeRaw`
        UPDATE "QuickMarkingJob"
        SET "state" = 'queued', "lockedUntil" = NULL, "pauses" = "pauses" + 1, "error" = NULL,
          "runAfter" = now() + ${delayMs} * interval '1 millisecond'
        WHERE ${owned} AND "state" = 'running'`,
    );
  }

  /**
   * Returns a running job to the queue for a wait that is not a provider pause, for example the
   * Kinopoisk day budget. The pause count stays, so the wait does not count for the pause limit.
   */
  async wait(jobId: string, delayMs: number): Promise<void> {
    await this.owned(
      jobId,
      (owned) => this.database.$executeRaw`
        UPDATE "QuickMarkingJob"
        SET "state" = 'queued', "lockedUntil" = NULL, "error" = NULL,
          "runAfter" = now() + ${delayMs} * interval '1 millisecond'
        WHERE ${owned} AND "state" = 'running'`,
    );
  }
}
