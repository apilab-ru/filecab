import type { QuickMarkingJobKind } from '@filecab/contracts';

/**
 * Does the work of one `job` value. A runner records counts, its position and provider waits
 * through `QuickMarkingJobStore`.
 */
export interface QuickMarkingJobRunner {
  readonly job: QuickMarkingJobKind;

  /** This job also starts after each succeeded job of these `job` values, because it uses the results. */
  readonly after?: readonly QuickMarkingJobKind[];

  /**
   * Runs a claimed job from its saved position. A return finishes the job as succeeded, unless the
   * runner paused it. A thrown provider limit or outage pauses the job, and another error fails it.
   * The signal fires on an operator stop, a lost lock or a shutdown: return after the current
   * record.
   */
  run(jobId: string, signal: AbortSignal): Promise<void>;

  /** Returns the next scheduled start, or null. */
  nextRunAt?(): Date | null;

  /** Returns the provider requests of the current provider day, or null. */
  requestsToday?(): Promise<number | null>;

  /** Returns a reason that is safe to show when a new job cannot start, or null. */
  canStart?(): Promise<string | null>;
}

/**
 * Injection token of the runner list. Nest has no multi providers, so the token is one shared
 * array, and the factory of each runner adds its runner to it.
 */
export const QUICK_MARKING_JOB_RUNNERS = Symbol('QUICK_MARKING_JOB_RUNNERS');
