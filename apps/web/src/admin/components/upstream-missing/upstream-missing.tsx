import './upstream-missing.scss';

import { useInterfacePreferences, useTranslation } from '@filecab/library';
import { formatDateTime } from '../../format';
import { useJobStatus } from '../../use-admin';
import type { UpstreamMissingProps } from './model-upstream-missing';

/** Shows the stored records that the provider of an import no longer returns. */
export function UpstreamMissing({ target }: UpstreamMissingProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const missing = useJobStatus(target).data?.upstreamMissing;

  if (!missing) return null;

  return (
    <div className="upstream-missing">
      <p className="upstream-missing__line">
        {t('adminUpstreamMissing', { total: missing.count })}
      </p>
      {missing.oldestFetchedAt && (
        <p className="upstream-missing__line">
          {t('adminOldestRead', { date: formatDateTime(missing.oldestFetchedAt, locale) })}
        </p>
      )}
    </div>
  );
}
