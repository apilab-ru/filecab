import './refresh-section.scss';

import { AdminJobTarget } from '../../models/admin-job';
import { JobPanel } from '../job-panel/job-panel';

/** Shows the detail refresh job of each refresh target. Now this is only Smotret. */
export function RefreshSection() {
  return (
    <div className="refresh-section">
      <JobPanel target={AdminJobTarget.SmotretRefresh} controls />
    </div>
  );
}
