import './poster-store-chart.scss';

import { useInterfacePreferences, useTranslation } from '@filecab/library';
import { formatBytes } from '../../format';
import { CHART_COLORS } from '../../models/chart-palette';
import { usePosterStatus } from '../../use-admin';
import { ChartFrame } from '../chart-frame/chart-frame';
import { ChartLegend } from '../chart-legend/chart-legend';

/** Shows the used bytes of the poster store against the worker share and the cap. */
export function PosterStoreChart() {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const posters = usePosterStatus();
  const store = posters.data?.store;
  const values = store
    ? [
        { label: t('adminStoreUsed'), bytes: store.usedBytes },
        { label: t('adminStoreWorker'), bytes: store.workerMaxBytes },
        { label: t('adminStoreCap'), bytes: store.maxBytes },
      ]
    : [];
  const title = t('adminChartStore');
  const summary = values
    .map(({ label, bytes }) => `${label}: ${formatBytes(bytes, locale)}`)
    .join(' · ');

  return (
    <ChartFrame
      title={title}
      pending={posters.isPending}
      error={posters.error}
      onRetry={() => void posters.refetch()}
      empty={!store}
      columns={[t('adminStoreValue'), t('adminStoreSize')]}
      rows={values.map(({ label, bytes }) => ({ label, values: [formatBytes(bytes, locale)] }))}
    >
      {store && (
        <div className="poster-store-chart">
          <svg
            className="poster-store-chart__meter"
            viewBox={`0 0 ${store.maxBytes || 1} 1`}
            preserveAspectRatio="none"
            role="img"
            aria-label={`${title}. ${summary}`}
          >
            <title>{summary}</title>
            <rect className="poster-store-chart__track" width={store.maxBytes} height="1" />
            <rect width={store.usedBytes} height="1" fill={CHART_COLORS.blue} />
            <line
              className="poster-store-chart__share"
              x1={store.workerMaxBytes}
              x2={store.workerMaxBytes}
              y1="0"
              y2="1"
            />
          </svg>
          <p className="poster-store-chart__summary">{summary}</p>
          <ChartLegend
            series={[{ key: 'used', label: t('adminStoreUsed'), color: CHART_COLORS.blue }]}
          />
        </div>
      )}
    </ChartFrame>
  );
}
