import type { AdminJobTarget } from '../../models/admin-job';

/** Selects the job of a panel. */
export interface JobPanelProps {
  target: AdminJobTarget;
  /** Shows the Start and Stop buttons. */
  controls?: boolean;
}
