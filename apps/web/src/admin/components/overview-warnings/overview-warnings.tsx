import './overview-warnings.scss';

import { useInterfacePreferences, useTranslation } from '@filecab/library';
import { formatDateTime } from '../../format';
import { AdminJobTarget } from '../../models/admin-job';
import { usePosterStatus } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import { FailedJobWarning } from '../failed-job-warning/failed-job-warning';

const TARGETS = Object.values(AdminJobTarget);

/** Shows a warning for each failed latest job and each active provider pause. */
export function OverviewWarnings() {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const posters = usePosterStatus();

  return (
    <>
      {posters.isError && (
        <AdminError error={posters.error} onRetry={() => void posters.refetch()} />
      )}
      <ul className="overview-warnings">
        {TARGETS.map((target) => (
          <FailedJobWarning key={target} target={target} />
        ))}
        {posters.data?.pauses.map(({ provider, pausedUntil }) => (
          <li className="overview-warnings__item" key={provider}>
            {t('adminProviderPaused', { provider, date: formatDateTime(pausedUntil, locale) })}
          </li>
        ))}
      </ul>
    </>
  );
}
