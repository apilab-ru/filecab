import './requests-today.scss';

import { useInterfacePreferences, useTranslation } from '@filecab/library';
import type { RequestsTodayProps } from './model-requests-today';

/** Shows how many Kinopoisk requests a job sent today. */
export function RequestsToday({ total }: RequestsTodayProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();

  return (
    <p className="requests-today">
      {t('adminKinopoiskToday')}: {new Intl.NumberFormat(locale).format(total)}
    </p>
  );
}
