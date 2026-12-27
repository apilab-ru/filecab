import './next-start.scss';

import { useInterfacePreferences, useTranslation } from '@filecab/library';
import { formatDateTime } from '../../format';
import type { NextStartProps } from './model-next-start';

/** Shows the next scheduled start of an import. */
export function NextStart({ nextRunAt }: NextStartProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();

  return (
    <p className="next-start">
      {nextRunAt
        ? t('adminNextStart', { date: formatDateTime(nextRunAt, locale) })
        : t('adminNotScheduled')}
    </p>
  );
}
