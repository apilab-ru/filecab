import './queue-chart.scss';

import { useTranslation } from '@filecab/library';
import { useImportQueue } from '../../use-admin';
import { ChartFrame } from '../chart-frame/chart-frame';
import { ChartLegend } from '../chart-legend/chart-legend';
import { QUEUE_PARTS, type QueueChartProps } from './model-queue-chart';

/** Charts the TMDB import queue with one horizontal stacked bar for each category. */
export function QueueChart({ active }: QueueChartProps) {
  const { t } = useTranslation();
  const queue = useImportQueue(active);
  const categories = queue.data?.categories ?? [];
  const series = QUEUE_PARTS.map(({ count, label, color }) => ({
    key: count,
    label: t(label),
    color,
  }));
  const totals = categories.map((row) =>
    QUEUE_PARTS.reduce((sum, { count }) => sum + row[count], 0),
  );
  const max = Math.max(0, ...totals);
  const title = t('adminQueue');

  return (
    <ChartFrame
      title={title}
      pending={queue.isPending}
      error={queue.error}
      onRetry={() => void queue.refetch()}
      empty={!max}
      columns={[
        t('adminQueueCategory'),
        ...series.map((part) => part.label),
        t('adminQueueNewRelease'),
      ]}
      rows={categories.map((row) => ({
        label: t(row.category),
        values: [...QUEUE_PARTS.map(({ count }) => row[count]), row.newReleasePending],
      }))}
    >
      <div className="queue-chart">
        {categories.map((row) => {
          let base = 0;

          return (
            <div className="queue-chart__row" key={row.category}>
              <span className="queue-chart__label">{t(row.category)}</span>
              <svg
                className="queue-chart__bar"
                viewBox={`0 0 ${max} 1`}
                preserveAspectRatio="none"
                role="img"
                aria-label={`${title}: ${t(row.category)}`}
              >
                {QUEUE_PARTS.map(({ count, label, color }) => {
                  const x = base;
                  base += row[count];

                  return (
                    <rect key={count} x={x} width={row[count]} height="1" fill={color}>
                      <title>{`${t(row.category)} · ${t(label)}: ${row[count]}`}</title>
                    </rect>
                  );
                })}
              </svg>
            </div>
          );
        })}
        <p className="queue-chart__axis">{t('adminQueueAxis', { total: max })}</p>
        <ChartLegend series={series} />
      </div>
    </ChartFrame>
  );
}
