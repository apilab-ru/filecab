import { useState } from 'react';
import { useTranslation } from '@filecab/library';
import { DEFAULT_PERIOD, PERIODS } from '../../models/chart';
import { CHART_COLORS } from '../../models/chart-palette';
import { useJobDaily } from '../../use-admin';
import { BarChart } from '../bar-chart/bar-chart';
import { ChartFrame } from '../chart-frame/chart-frame';
import type { HistoryChartProps } from '../outcomes-chart/model-outcomes-chart';

/** Charts the library entries that the jobs of each day updated. */
export function EntriesChart({ filter }: HistoryChartProps) {
  const { t } = useTranslation();
  const [days, setDays] = useState(DEFAULT_PERIOD);
  const daily = useJobDaily(filter, days);
  const data = daily.data?.days ?? [];
  const title = t('adminEntries');

  return (
    <ChartFrame
      title={title}
      period={{ value: days, options: PERIODS, onChange: setDays }}
      pending={daily.isPending}
      error={daily.error}
      onRetry={() => void daily.refetch()}
      empty={!data.some((day) => day.runs)}
      columns={[t('adminDate'), title]}
      rows={data.map((day) => ({ label: day.date, values: [day.entries] }))}
    >
      <BarChart
        label={title}
        series={[{ key: 'entries', label: title, color: CHART_COLORS.blue }]}
        bars={data.map((day) => ({ label: day.date.slice(5), values: [day.entries] }))}
        xLabel={t('adminDateUtc')}
        yLabel={t('adminRecords')}
      />
    </ChartFrame>
  );
}
