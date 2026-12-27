import {
  ApiErrorCode,
  CatalogImportJobKind,
  CatalogImportJobState,
  type CatalogImportJob,
} from '@filecab/contracts';
import * as Sentry from '@sentry/nestjs';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { MAX_PROVIDER_PAUSES, providerPause } from '../catalog/provider-pause';
import { JOB_LOCK_MS } from '../durable-job/job-lease';
import { nextRetry } from '../durable-job/job-retry';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import {
  cancelImportJob,
  claimImportJob,
  insertImportJob,
  type ClaimedImportJob,
  type ImportJobLease,
} from './import-job-store';
import { ImportStepResult, type ImportSource, type ImportStep } from './model-import-source';

/** The runner renews the lock this often during a step. */
const RENEW_MS = JOB_LOCK_MS / 4;

/** A shutdown waits this long for the running steps. Later, the lock of the job expires. */
const SHUTDOWN_WAIT_MS = 15_000;

/** The reason of a job, and of a rejected start, when the provider or its import is off. */
const DISABLED = 'Catalog import of this provider is disabled';

/** The job state after each step result. A pause requeues the job with a wait. */
const RESULT_STATES: Readonly<Record<ImportStepResult, CatalogImportJobState>> = {
  [ImportStepResult.Continue]: CatalogImportJobState.Running,
  [ImportStepResult.Pause]: CatalogImportJobState.Queued,
  [ImportStepResult.Done]: CatalogImportJobState.Succeeded,
  [ImportStepResult.Stop]: CatalogImportJobState.Failed,
};

/** Adds the counts of a step to the counts of the job. */
function addCounts(
  counts: CatalogImportJob['counts'],
  added: ImportStep['counts'] = {},
): CatalogImportJob['counts'] {
  const total = { ...counts };

  for (const key of Object.keys(added) as Array<keyof CatalogImportJob['counts']>)
    total[key] = (total[key] ?? 0) + (added[key] ?? 0);

  return total;
}

/** Returns a reason of a failure that is safe to store. */
function safeReason(error: unknown): string {
  return error instanceof ApiException ? error.safeMessage : 'Unexpected error';
}

/**
 * Runs the durable import jobs. Each provider has its own loop, so that a long import of one
 * provider does not stop the other. Several instances can run; claims never overlap.
 */
export class CatalogImportRunner implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private readonly active = new Map<string, Promise<void>>();
  /** Aborts the running step of each provider in this process. */
  private readonly steps = new Map<string, AbortController>();
  private readonly shutdown = new AbortController();

  constructor(
    private readonly database: PrismaClient,
    private readonly sources: ImportSource[],
    private readonly pollMs: number | null = null,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.pollMs || this.timer) return;

    this.timer = setInterval(() => void this.tick(), this.pollMs);
    this.timer.unref();
  }

  /** Stops the running steps. Their jobs return to the queue, so another instance can continue. */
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

  /**
   * Starts an operator import. An active job stays, and a waiting job continues at once. Throws
   * when the provider or its import is off.
   */
  async start(provider: string): Promise<void> {
    const source = this.sources.find((item) => item.provider === provider);

    if (!source?.available())
      throw new ApiException(503, ApiErrorCode.ProviderUnavailable, DISABLED);

    const active = await this.database.$queryRaw<unknown[]>`
      UPDATE "CatalogImportJob"
      SET "runAfter" = LEAST("runAfter", now())
      WHERE "provider" = ${provider} AND "state" IN ('queued', 'running')
      RETURNING "id"`;

    if (!active.length)
      await insertImportJob(
        this.database,
        provider,
        CatalogImportJobKind.Full,
        await source.start(CatalogImportJobKind.Full),
      );

    if (this.timer) setImmediate(() => void this.tick());
  }

  /**
   * Cancels the active job of a provider. A step of this process stops after its current record.
   * A step of another instance sees the stop before its next record. The counts stay.
   */
  async stop(provider: string): Promise<void> {
    if (await cancelImportJob(this.database, provider)) this.steps.get(provider)?.abort();
  }

  /** Runs the ready jobs of all providers. Reports failures; never rejects. */
  async tick(): Promise<void> {
    await Promise.all(this.sources.map((source) => this.drain(source)));
  }

  /** Runs the ready jobs of one provider. A call during a run returns at once. */
  private async drain(source: ImportSource): Promise<void> {
    if (this.active.has(source.provider) || this.shutdown.signal.aborted) return;

    const run = this.runJobs(source);
    this.active.set(source.provider, run);
    await run;
    this.active.delete(source.provider);
  }

  private async runJobs(source: ImportSource): Promise<void> {
    try {
      while (!this.shutdown.signal.aborted) {
        const claimed = await claimImportJob(this.database, source.provider);

        if (!claimed) return;

        await this.runJob(source, claimed.job, claimed.lease);
      }
    } catch (error) {
      // The next poll tries again, and the lock of a claimed job expires.
      Sentry.captureException(error);
    }
  }

  /** Runs the steps of a claimed job until it ends, waits, or belongs to another instance. */
  private async runJob(
    source: ImportSource,
    claimed: ClaimedImportJob,
    lease: ImportJobLease,
  ): Promise<void> {
    let job = claimed;

    if (!source.available()) {
      await lease.save({ state: CatalogImportJobState.Failed, error: DISABLED });

      return;
    }

    while (true) {
      let step: ImportStep;

      try {
        step = await this.runStep(source, job, lease);
      } catch (error) {
        return this.fail(job, lease, error);
      }

      const { result, phase, cursor, progress } = step;
      const stopping = result === ImportStepResult.Continue && this.shutdown.signal.aborted;
      job = {
        ...job,
        phase,
        cursor,
        progress,
        counts: addCounts(job.counts, step.counts),
        entries: job.entries + (step.entries ?? 0),
        pauses: job.pauses + (result === ImportStepResult.Pause ? 1 : 0),
        error: result === ImportStepResult.Stop ? (step.error ?? 'Import stopped') : null,
      };
      const saved = await lease.save({
        state: stopping ? CatalogImportJobState.Queued : RESULT_STATES[result],
        progress: job,
        pauses: job.pauses,
        error: job.error,
        delayMs: result === ImportStepResult.Pause ? step.delayMs : 0,
      });

      if (!saved || stopping || result !== ImportStepResult.Continue) return;
    }
  }

  /**
   * Runs one step and renews the lock. A shutdown, a stop or a lost lock aborts the step. The step
   * checks the job before each record, so a stop by another instance ends it at once.
   */
  private async runStep(
    source: ImportSource,
    { id: jobId, kind, phase, cursor, progress }: ClaimedImportJob,
    lease: ImportJobLease,
  ): Promise<ImportStep> {
    const lost = new AbortController();
    this.steps.set(source.provider, lost);
    const renewal = setInterval(() => {
      lease.renew().then(
        (held) => {
          if (!held) lost.abort();
        },
        // A short database outage. The next renewal tries again.
        () => undefined,
      );
    }, RENEW_MS);
    const signal = AbortSignal.any([this.shutdown.signal, lost.signal]);
    const active = async (): Promise<boolean> => {
      if (signal.aborted) return false;

      // A short database outage. The next record meets it, or the renewal stops the step.
      const held = await lease.stillActive().catch(() => true);

      if (!held) lost.abort();

      return held && !signal.aborted;
    };

    try {
      return await source.step({ jobId, kind, phase, cursor, progress }, signal, active);
    } finally {
      clearInterval(renewal);
      this.steps.delete(source.provider);
    }
  }

  /**
   * Handles a failed step. A provider limit or outage pauses the job. Another failure requeues it
   * with a longer wait each time. The job fails after too many of them. The position stays.
   */
  private async fail(job: ClaimedImportJob, lease: ImportJobLease, error: unknown): Promise<void> {
    if (this.shutdown.signal.aborted) {
      await lease.save({ state: CatalogImportJobState.Queued });

      return;
    }

    const pause = providerPause(error, job.pauses);

    if (pause && job.pauses < MAX_PROVIDER_PAUSES) {
      await lease.save({
        state: CatalogImportJobState.Queued,
        pauses: job.pauses + 1,
        error: null,
        delayMs: pause.delayMs,
      });

      return;
    }

    Sentry.captureException(error);

    if (pause) {
      await lease.save({ state: CatalogImportJobState.Failed, error: 'Too many provider pauses' });

      return;
    }

    const { error: reason, delayMs } = nextRetry(job.error, safeReason(error));

    await lease.save(
      delayMs === null
        ? { state: CatalogImportJobState.Failed, error: reason }
        : { state: CatalogImportJobState.Queued, error: reason, delayMs },
    );
  }
}
