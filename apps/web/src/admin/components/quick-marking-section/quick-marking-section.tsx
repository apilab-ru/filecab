import './quick-marking-section.scss';

import { AdminJobTarget } from '../../models/admin-job';
import { JobPanel } from '../job-panel/job-panel';

/** The quick marking jobs in the order of the specification. */
const TARGETS = [
  AdminJobTarget.Shikimori,
  AdminJobTarget.QueueBuild,
  AdminJobTarget.TmdbVotes,
  AdminJobTarget.TmdbDetails,
  AdminJobTarget.TmdbBefore1980,
  AdminJobTarget.KinopoiskVotes,
];

/** Shows the quick marking jobs. */
export function QuickMarkingSection() {
  return (
    <div className="quick-marking-section">
      {TARGETS.map((target) => (
        <JobPanel key={target} target={target} controls />
      ))}
    </div>
  );
}
