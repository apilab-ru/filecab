import type {
  CatalogImportJobKind,
  CatalogImportOutcome,
  CatalogImportPhase,
} from '@filecab/contracts';

/** The durable position of an import job. The provider source owns the shape of `progress`. */
export interface ImportPosition {
  phase: CatalogImportPhase | null;
  cursor: string | null;
  progress: Record<string, unknown>;
}

/** A claimed import job, as a provider source sees it. */
export interface ImportJobContext extends ImportPosition {
  jobId: string;
  kind: CatalogImportJobKind;
}

/**
 * Resolves to false when the job stopped or another instance has it. A step calls it before each
 * new record and then starts no more records. A false answer also aborts the signal of the step.
 */
export type ImportJobActive = () => Promise<boolean>;

/** Tells the runner what to do after one step. */
export enum ImportStepResult {
  /** Save the position and run the next step. */
  Continue = 'continue',
  /** Save the position and finish the job as succeeded. */
  Done = 'done',
  /** Save the position and wait `delayMs`. The source limits the number of such pauses. */
  Pause = 'pause',
  /** Save the position and finish the job as failed with `error`. An operator starts it again. */
  Stop = 'stop',
}

/** The result of one bounded step. The runner saves it in one statement and adds the counts. */
export interface ImportStep extends ImportPosition {
  result: ImportStepResult;
  counts?: Partial<Record<CatalogImportOutcome, number>>;
  /** Library entries that received a new snapshot. */
  entries?: number;
  delayMs?: number;
  /** Safe reason without secrets or provider payloads. */
  error?: string;
}

/**
 * Reads one provider for the import runner. The runner owns the claim, the lock, the pauses, the
 * storage of the position, the admin routes and the scheduler. A step can run again after a
 * restart, so its writes must be repeatable.
 *
 * - The runner saves `phase`, `cursor`, `progress` and the counts of every step result, also of
 *   `Done` and `Stop`. A later job can read them.
 * - The runner renews the lock during a step.
 * - A source reports a `Stop` and each failed record to Sentry. The runner does not report them.
 * - A step can throw. A provider limit or outage then pauses the job. After another error, the
 *   runner reports it and tries the step again, at most 5 times in a row. A thrown step saves no
 *   counts, so return the finished part first.
 */
export interface ImportSource {
  readonly provider: string;
  /** False when the provider or its import switch is off. The start route then rejects the job. */
  available(): boolean;
  /** The kind that the daily schedule starts, or null when the condition of the schedule fails. */
  scheduledKind(): Promise<CatalogImportJobKind | null>;
  /** The position of a new job. */
  start(kind: CatalogImportJobKind): Promise<ImportPosition>;
  /**
   * Does one bounded part of the work, for example one list page or one record. When `signal`
   * aborts or `active` resolves to false, return `Continue` with the finished part soon. A step
   * with several records calls `active` before each of them.
   */
  step(job: ImportJobContext, signal: AbortSignal, active: ImportJobActive): Promise<ImportStep>;
}
