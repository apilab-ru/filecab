import type { AdminJob } from '../../models/admin-job';

/** Supplies the job and the time of its latest status read. */
export interface JobFieldsProps {
  job: AdminJob;
  now: number;
}
