import { CatalogImportJobState } from '@filecab/contracts';
import type { AdminJob } from './admin-job';
import type { MessageKey } from '@filecab/library';

/** The state that a job card shows. A queued job with a future resume time is waiting. */
export enum AdminJobState {
  Queued = 'queued',
  Waiting = 'waiting',
  Running = 'running',
  Succeeded = 'succeeded',
  Failed = 'failed',
  Cancelled = 'cancelled',
}

export const JOB_STATE_LABELS = {
  [AdminJobState.Queued]: 'adminStateQueued',
  [AdminJobState.Waiting]: 'adminStateWaiting',
  [AdminJobState.Running]: 'adminStateRunning',
  [AdminJobState.Succeeded]: 'adminStateSucceeded',
  [AdminJobState.Failed]: 'adminStateFailed',
  [AdminJobState.Cancelled]: 'adminStateCancelled',
} as const satisfies Record<AdminJobState, MessageKey>;

/** All job types use the state values of the import job. */
const ACTIVE_STATES: string[] = [CatalogImportJobState.Queued, CatalogImportJobState.Running];

/** Tells whether a job is queued or running. */
export function isJobActive(job: AdminJob | null | undefined): boolean {
  return !!job && ACTIVE_STATES.includes(job.state);
}

/** Returns the state to show at a given time. */
export function displayState(job: AdminJob, now: number): AdminJobState {
  const state = job.state as string as AdminJobState;

  if (state === AdminJobState.Queued && job.resumeAt && Date.parse(job.resumeAt) > now)
    return AdminJobState.Waiting;

  return state;
}
