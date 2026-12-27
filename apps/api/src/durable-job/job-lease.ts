import type { CatalogEnrichmentJobState, CatalogImportJobState } from '@filecab/contracts';
import { Prisma, type PrismaClient } from '../generated/prisma/client';

/** A job lock lasts 2 minutes. The runner renews it during its work. */
export const JOB_LOCK_MS = 2 * 60 * 1000;

/** The lock of a job as a number. A new claim always has a larger one, so it names the owner. */
const LOCK_TOKEN = Prisma.sql`(EXTRACT(EPOCH FROM "lockedUntil") * 1000)::float8`;

const NEW_LOCK = Prisma.sql`now() + ${JOB_LOCK_MS} * interval '1 millisecond'`;

/** The states of a durable job. Both state enums have the same values. Only `cancelJob` cancels. */
export type JobState = `${CatalogImportJobState | CatalogEnrichmentJobState}`;

/** Describes the table of one job kind. All these tables have the same state columns. */
export interface JobTable<Progress> {
  /** The quoted table name. */
  name: Prisma.Sql;
  /** The columns that a claim returns. They contain `id`. */
  claimed: Prisma.Sql;
  /** Builds the assignments of the progress columns. */
  progressColumns(progress: Progress): Prisma.Sql[];
}

/** The new state of a job after a step. SQL computes all times from the database time. */
export interface JobChange<Progress> {
  state: JobState;
  progress?: Progress;
  pauses?: number;
  error?: string | null;
  /** The wait of a queued job. */
  delayMs?: number;
}

/** A job that this process claimed, with its lock. */
export interface ClaimedJob<Job, Progress> {
  job: Job;
  lease: JobLease<Progress>;
}

/**
 * Holds the lock of a claimed job. Each write checks that the lock is still from this claim, so a
 * process that lost its job cannot change it. The writes run one after another.
 */
export class JobLease<Progress> {
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly database: PrismaClient,
    private readonly table: JobTable<Progress>,
    private readonly jobId: string,
    private lock: number,
  ) {}

  /** Extends the lock. Returns false when another process has the job. */
  renew(): Promise<boolean> {
    return this.write(Prisma.sql`"lockedUntil" = ${NEW_LOCK}`);
  }

  /**
   * Tells whether this claim still runs the job, for example before a new record. One read by the
   * primary key, after the earlier writes. Returns false after a stop or when another process has
   * the job.
   */
  stillActive(): Promise<boolean> {
    const result = this.last.then(async () => {
      const rows = await this.database.$queryRaw<unknown[]>`
        SELECT 1 FROM ${this.table.name}
        WHERE "id" = ${this.jobId}::uuid AND "state" = 'running'
          AND ${LOCK_TOKEN} = ${this.lock}::float8`;

      return rows.length > 0;
    });
    this.last = result.catch(() => undefined);

    return result;
  }

  /** Saves a change in one statement. Returns false when another process has the job. */
  save({ state, progress, pauses, error, delayMs = 0 }: JobChange<Progress>): Promise<boolean> {
    const columns = [
      Prisma.sql`"state" = ${state}`,
      state === 'running'
        ? Prisma.sql`"lockedUntil" = ${NEW_LOCK}`
        : Prisma.sql`"lockedUntil" = NULL`,
    ];

    if (state === 'queued')
      columns.push(Prisma.sql`"runAfter" = now() + ${delayMs} * interval '1 millisecond'`);

    if (state === 'succeeded' || state === 'failed') columns.push(Prisma.sql`"finishedAt" = now()`);

    if (progress) columns.push(...this.table.progressColumns(progress));

    if (pauses !== undefined) columns.push(Prisma.sql`"pauses" = ${pauses}`);

    if (error !== undefined) columns.push(Prisma.sql`"error" = ${error}`);

    return this.write(Prisma.join(columns), progress);
  }

  /**
   * Runs a write after the earlier ones and keeps the new lock. When an operator stopped the job
   * during this claim, the write saves only the progress, and the job stays cancelled.
   */
  private write(columns: Prisma.Sql, progress?: Progress): Promise<boolean> {
    const result = this.last.then(async () => {
      const [row] = await this.database.$queryRaw<Array<{ lock: number | null }>>`
        UPDATE ${this.table.name}
        SET ${columns}
        WHERE "id" = ${this.jobId}::uuid AND "state" = 'running'
          AND ${LOCK_TOKEN} = ${this.lock}::float8
        RETURNING ${LOCK_TOKEN} AS "lock"`;

      if (row?.lock) this.lock = row.lock;

      if (!row && progress) await this.saveStopped(progress);

      return row !== undefined;
    });
    this.last = result.catch(() => undefined);

    return result;
  }

  /** Saves the progress of the last step of a job that was stopped during this claim. */
  private async saveStopped(progress: Progress): Promise<void> {
    await this.database.$executeRaw`
      UPDATE ${this.table.name}
      SET ${Prisma.join([...this.table.progressColumns(progress), Prisma.sql`"lockedUntil" = NULL`])}
      WHERE "id" = ${this.jobId}::uuid AND "state" = 'cancelled'
        AND ${LOCK_TOKEN} = ${this.lock}::float8`;
  }
}

/**
 * Cancels the active job that matches the condition. The lock stays, so the process that runs the
 * job can still save the progress of its current step. Returns the number of cancelled jobs.
 */
export function cancelJob(
  database: PrismaClient,
  table: Pick<JobTable<unknown>, 'name'>,
  condition: Prisma.Sql,
): Promise<number> {
  return database.$executeRaw`
    UPDATE ${table.name}
    SET "state" = 'cancelled', "finishedAt" = now()
    WHERE ${condition} AND "state" IN ('queued', 'running')`;
}

/**
 * Claims one ready job that matches the condition, or a running job with an expired lock.
 * Several instances can claim at the same time; claims never overlap.
 */
export async function claimJob<Job extends { id: string }, Progress>(
  database: PrismaClient,
  table: JobTable<Progress>,
  condition: Prisma.Sql = Prisma.sql`TRUE`,
): Promise<ClaimedJob<Job, Progress> | null> {
  const [row] = await database.$queryRaw<Array<Job & { lock: number }>>`
    UPDATE ${table.name}
    SET "state" = 'running', "lockedUntil" = ${NEW_LOCK}
    WHERE "id" = (
      SELECT "id" FROM ${table.name}
      WHERE ${condition}
        AND (
          ("state" = 'queued' AND "runAfter" <= now())
          OR ("state" = 'running' AND "lockedUntil" < now())
        )
      ORDER BY "runAfter"
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING ${table.claimed}, ${LOCK_TOKEN} AS "lock"`;

  return row ? { job: row, lease: new JobLease(database, table, row.id, row.lock) } : null;
}
