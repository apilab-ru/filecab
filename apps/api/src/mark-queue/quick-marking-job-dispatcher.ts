import { QuickMarkingJobState, type QuickMarkingJobKind } from '@filecab/contracts';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { MAX_PROVIDER_PAUSES, providerPause } from '../catalog/provider-pause';
import { JOB_LOCK_MS } from '../durable-job/job-lease';
import { ApiException } from '../http/api-error';
import type { QuickMarkingJobRunner } from './quick-marking-job-runner';
import type { ClaimedQuickMarkingJob, QuickMarkingJobStore } from './quick-marking-job-store';
import type { QuickMarkingLease } from './quick-marking-lease';

/** The dispatcher renews the lock this often during a run. */
const RENEW_MS = JOB_LOCK_MS / 4;

/** A shutdown waits this long for the running jobs. Later, the lock of the job expires. */
const SHUTDOWN_WAIT_MS = 15_000;

/**
 * Runs the durable quick marking jobs. Each `job` value has its own loop, so that a long pass does
 * not stop the other jobs. A job without a runner stays queued.
 */
export class QuickMarkingJobDispatcher implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private readonly active = new Map<QuickMarkingJobKind, Promise<void>>();
  /** Aborts the running job of each `job` value in this process. */
  private readonly runs = new Map<QuickMarkingJobKind, AbortController>();
  private readonly shutdown = new AbortController();

  constructor(
    private readonly store: QuickMarkingJobStore,
    private readonly runners: readonly QuickMarkingJobRunner[],
    private readonly pollMs: number | null = null,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.pollMs || this.timer) return;

    this.timer = setInterval(() => void this.tick(), this.pollMs);
    this.timer.unref();
  }

  /** Stops the running jobs. They return to the queue, so another instance can continue. */
  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);

    this.timer = null;
    this.shutdown.abort();

    if (!this.active.size) return;

    let deadline: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.all(this.active.values()),
      new Promise((resolve) => {
        deadline = setTimeout(resolve, SHUTDOWN_WAIT_MS);
      }),
    ]);
    clearTimeout(deadline);
  }

  /** Starts the ready jobs at once when this process polls. */
  wake(): void {
    if (this.timer) setImmediate(() => void this.tick());
  }

  /** Aborts the run of a stopped job in this process. */
  abort(job: QuickMarkingJobKind): void {
    this.runs.get(job)?.abort();
  }

  /** Runs the ready jobs of all runners. Reports failures; never rejects. */
  async tick(): Promise<void> {
    await Promise.all(this.runners.map((runner) => this.drain(runner)));
  }

  /** Runs the ready job of one runner. A call during a run returns at once. */
  private async drain(runner: QuickMarkingJobRunner): Promise<void> {
    if (this.active.has(runner.job) || this.shutdown.signal.aborted) return;

    const run = this.runReady(runner);
    this.active.set(runner.job, run);
    await run;
    this.active.delete(runner.job);
  }

  /** Claims and runs one ready job. The next poll takes the next one. */
  private async runReady(runner: QuickMarkingJobRunner): Promise<void> {
    try {
      if (runner.after) await this.store.createAfter(runner.job, runner.after);

      const claimed = await this.store.claim(runner.job);

      if (claimed) await this.runJob(runner, claimed.job, claimed.lease);
    } catch (error) {
      // The next poll tries again, and the lock of a claimed job expires.
      Sentry.captureException(error);
    }
  }

  /**
   * Runs a claimed job and renews its lock. The lease changes only a job that is still running, so
   * a paused or stopped job keeps its state.
   */
  private async runJob(
    runner: QuickMarkingJobRunner,
    { id, pauses }: ClaimedQuickMarkingJob,
    lease: QuickMarkingLease,
  ): Promise<void> {
    const lost = new AbortController();
    this.runs.set(runner.job, lost);
    const renewal = setInterval(() => {
      lease.renew().then(
        (held) => {
          if (!held) lost.abort();
        },
        // A short database outage. The next renewal tries again.
        () => undefined,
      );
    }, RENEW_MS);

    try {
      await runner.run(id, AbortSignal.any([this.shutdown.signal, lost.signal]));
      await lease.save({
        state: this.shutdown.signal.aborted
          ? QuickMarkingJobState.Queued
          : QuickMarkingJobState.Succeeded,
        error: null,
      });
    } catch (error) {
      await this.fail(lease, pauses, error);
    } finally {
      clearInterval(renewal);
      this.runs.delete(runner.job);
      this.store.release(id);
    }
  }

  /** Requeues a job after a shutdown or a provider limit. Another failure fails the job. */
  private async fail(lease: QuickMarkingLease, pauses: number, error: unknown): Promise<void> {
    if (this.shutdown.signal.aborted) {
      await lease.save({ state: QuickMarkingJobState.Queued });

      return;
    }

    const pause = providerPause(error, pauses);

    if (pause && pauses < MAX_PROVIDER_PAUSES) {
      await lease.save({
        state: QuickMarkingJobState.Queued,
        pauses: pauses + 1,
        error: null,
        delayMs: pause.delayMs,
      });

      return;
    }

    Sentry.captureException(error);
    const reason = error instanceof ApiException ? error.safeMessage : 'Unexpected error';

    await lease.save({
      state: QuickMarkingJobState.Failed,
      error: pause ? 'Too many provider pauses' : reason,
    });
  }
}
