import type { AdminJobStatus, AdminJobTarget } from '../../models/admin-job';

/** Supplies the job and its latest status. */
export interface JobActionsProps {
  target: AdminJobTarget;
  /** Missing while the status loads. */
  status?: AdminJobStatus;
}
