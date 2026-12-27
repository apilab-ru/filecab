import type { AdminJobTarget } from '../../models/admin-job';

/** Selects the job to watch. */
export interface FailedJobWarningProps {
  target: AdminJobTarget;
}
