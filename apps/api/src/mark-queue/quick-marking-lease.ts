import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { JOB_LOCK_MS, type JobChange } from '../durable-job/job-lease';

/** The lock of a job as a number. A new claim always has a larger one, so it names the owner. */
const QUICK_MARKING_LOCK_TOKEN = Prisma.sql`(EXTRACT(EPOCH FROM "lockedUntil") * 1000)::float8`;

const QUICK_MARKING_NEW_LOCK = Prisma.sql`now() + ${JOB_LOCK_MS} * interval '1 millisecond'`;

/**
 * Holds the lock of a claimed quick marking job, like `JobLease`. The runner writes of the job also
 * go through it: `exclusive` gives them the condition of this claim, so a process that lost the
 * job cannot change the job or its rows. All writes run one after another, so a renewal never
 * changes the lock during a write.
 */
export class QuickMarkingLease {
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly database: PrismaClient,
    private readonly jobId: string,
    private lock: number,
  ) {}

  /**
   * Runs a task after the earlier writes. The task gets the SQL condition of a job row that this
   * claim still holds. A stopped job keeps the lock, so the condition also matches it.
   */
  exclusive<T>(task: (owned: Prisma.Sql) => Promise<T>): Promise<T> {
    // The lock is read when the task starts, after the earlier renewals changed it.
    const result = this.last.then(() =>
      task(
        Prisma.sql`"id" = ${this.jobId}::uuid
          AND ${QUICK_MARKING_LOCK_TOKEN} = ${this.lock}::float8`,
      ),
    );
    this.last = result.catch(() => undefined);

    return result;
  }

  /** Extends the lock. Returns false when another process has the job or the job stopped. */
  renew(): Promise<boolean> {
    return this.write(Prisma.sql`"lockedUntil" = ${QUICK_MARKING_NEW_LOCK}`);
  }

  /** Saves the state of a running job in one statement. Returns false when it no longer runs. */
  save({ state, pauses, error, delayMs = 0 }: JobChange<never>): Promise<boolean> {
    const columns = [
      Prisma.sql`"state" = ${state}`,
      state === 'running'
        ? Prisma.sql`"lockedUntil" = ${QUICK_MARKING_NEW_LOCK}`
        : Prisma.sql`"lockedUntil" = NULL`,
    ];

    if (state === 'queued')
      columns.push(Prisma.sql`"runAfter" = now() + ${delayMs} * interval '1 millisecond'`);

    if (state === 'succeeded' || state === 'failed') columns.push(Prisma.sql`"finishedAt" = now()`);

    if (pauses !== undefined) columns.push(Prisma.sql`"pauses" = ${pauses}`);

    if (error !== undefined) columns.push(Prisma.sql`"error" = ${error}`);

    return this.write(Prisma.join(columns));
  }

  /** Updates the running job of this claim and keeps the new lock. */
  private write(columns: Prisma.Sql): Promise<boolean> {
    return this.exclusive(async (owned) => {
      const [row] = await this.database.$queryRaw<Array<{ lock: number | null }>>`
        UPDATE "QuickMarkingJob" SET ${columns}
        WHERE ${owned} AND "state" = 'running'
        RETURNING ${QUICK_MARKING_LOCK_TOKEN} AS "lock"`;

      if (row?.lock) this.lock = row.lock;

      return row !== undefined;
    });
  }
}
