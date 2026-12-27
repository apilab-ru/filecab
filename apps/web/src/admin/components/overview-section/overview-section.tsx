import './overview-section.scss';

import { AdminJobTarget } from '../../models/admin-job';
import { JobPanel } from '../job-panel/job-panel';
import { OverviewWarnings } from '../overview-warnings/overview-warnings';
import { PosterStoreChart } from '../poster-store-chart/poster-store-chart';

const TARGETS = Object.values(AdminJobTarget);

/** Shows the warnings and the latest job of each job type and provider. */
export function OverviewSection() {
  return (
    <div className="overview-section">
      <OverviewWarnings />
      <div className="overview-section__cards">
        {TARGETS.map((target) => (
          <JobPanel key={target} target={target} />
        ))}
      </div>
      <PosterStoreChart />
    </div>
  );
}
