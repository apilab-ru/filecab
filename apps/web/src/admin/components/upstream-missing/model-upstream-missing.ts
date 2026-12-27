import type { AdminJobTarget } from '../../models/admin-job';

/** Selects the import whose missing records show. */
export interface UpstreamMissingProps {
  target: AdminJobTarget;
}
