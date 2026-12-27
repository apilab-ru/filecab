import './imports-section.scss';

import { AdminJobTarget } from '../../models/admin-job';
import { isJobActive } from '../../models/job-state';
import { useJobStatus } from '../../use-admin';
import { ImportQueue } from '../import-queue/import-queue';
import { JobPanel } from '../job-panel/job-panel';
import { UpstreamMissing } from '../upstream-missing/upstream-missing';

const TARGETS = [AdminJobTarget.TmdbImport, AdminJobTarget.SmotretImport];

/** Shows the imports with their missing records, and the TMDB queue. */
export function ImportsSection() {
  const tmdb = useJobStatus(AdminJobTarget.TmdbImport);

  return (
    <div className="imports-section">
      <div className="imports-section__cards">
        {TARGETS.map((target) => (
          <div className="imports-section__column" key={target}>
            <JobPanel target={target} controls />
            <UpstreamMissing target={target} />
          </div>
        ))}
      </div>
      <ImportQueue active={isJobActive(tmdb.data?.job)} />
    </div>
  );
}
