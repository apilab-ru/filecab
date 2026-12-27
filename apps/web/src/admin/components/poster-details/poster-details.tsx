import './poster-details.scss';

import { useInterfacePreferences, useTranslation } from '@filecab/library';
import { formatBytes, formatDateTime } from '../../format';
import type { PosterDetailsProps } from './model-poster-details';

/** Lists each value of the poster worker and the poster store. */
export function PosterDetails({ status }: PosterDetailsProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { store, files, lastRunAt, nextRunAt, kinopoiskToday: today, pauses } = status;
  const date = (value: string | null) =>
    value ? formatDateTime(value, locale) : t('adminNotScheduled');
  const rows = [
    [t('adminStoreUsed'), formatBytes(store.usedBytes, locale)],
    [t('adminStoreWorker'), formatBytes(store.workerMaxBytes, locale)],
    [t('adminStoreCap'), formatBytes(store.maxBytes, locale)],
    [t('adminFilesDownloading'), files.states.downloading],
    [t('adminFilesStored'), files.states.stored],
    [t('adminFilesWorker'), files.origins.worker],
    [t('adminFilesResolve'), files.origins.resolve],
    [t('adminFilesPinned'), files.pinned],
    [t('adminLastRun'), lastRunAt ? formatDateTime(lastRunAt, locale) : t('adminNever')],
    [t('adminNextRun'), date(nextRunAt)],
    ...(today
      ? [
          [t('adminRequestsLimit'), today.requestsLimit],
          [t('adminRequestsUsed'), today.requestsUsed],
          [t('adminPosterRequests'), today.posterRequests],
          [t('adminExhausted'), t(today.exhausted ? 'adminYes' : 'adminNo')],
          [t('adminResetAt'), formatDateTime(today.resetAt, locale)],
        ]
      : [[t('adminKinopoiskToday'), t('adminNoBudget')]]),
  ];

  return (
    <div className="poster-details">
      <dl className="poster-details__list">
        {rows.map(([label, value]) => (
          <div className="poster-details__row" key={label}>
            <dt className="poster-details__label">{label}</dt>
            <dd className="poster-details__value">{value}</dd>
          </div>
        ))}
      </dl>
      {pauses.map(({ provider, pausedUntil }) => (
        <p className="poster-details__pause" key={provider}>
          {t('adminProviderPaused', { provider, date: formatDateTime(pausedUntil, locale) })}
        </p>
      ))}
    </div>
  );
}
