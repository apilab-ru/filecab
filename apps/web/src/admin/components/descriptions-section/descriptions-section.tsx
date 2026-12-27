import './descriptions-section.scss';

import { AdminJobTarget } from '../../models/admin-job';
import { JobPanel } from '../job-panel/job-panel';

/** Shows the English description job. */
export function DescriptionsSection() {
  return (
    <div className="descriptions-section">
      <JobPanel target={AdminJobTarget.Descriptions} controls />
    </div>
  );
}
