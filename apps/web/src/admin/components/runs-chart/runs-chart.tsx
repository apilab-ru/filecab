import { useState } from 'react';
import { useTranslation } from '@filecab/library';
import { DEFAULT_PERIOD, PERIODS } from '../../models/chart';
import { RUN_STATE_COLORS } from '../../models/chart-palette';
import { JOB_STATE_LABELS } from '../../models/job-state';
import { useJobDaily } from '../../use-admin';
import { BarChart } from '../bar-chart/bar-chart';
import { ChartFrame } from '../chart-frame/chart-frame';
import type { HistoryChartProps } from '../outcomes-chart/model-outcomes-chart';

const STATES = Object.keys(RUN_STATE_COLORS) as (keyof typeof RUN_STATE_COLORS)[];

/** Charts the succeeded, failed and cancelled runs of each day. */
export function RunsChart({ filter }: HistoryChartProps) {
  const { t } = useTranslation();
  const [days, setDays] = useState(DEFAULT_PERIOD);
  const daily = useJobDaily(filter, days);
  const data = daily.data?.days ?? [];
  const series = STATES.map((state) => ({
    key: state,
    label: t(JOB_STATE_LABELS[state]),
    color: RUN_STATE_COLORS[state],
  }));
  const bars = data.map((day) => ({
    label: day.date.slice(5),
    values: STATES.map((state) => day.states[state] ?? 0),
  }));
  const title = t('adminChartRuns');

  return (
    <ChartFrame
      title={title}
      period={{ value: days, options: PERIODS, onChange: setDays }}
      pending={daily.isPending}
      error={daily.error}
      onRetry={() => void daily.refetch()}
      empty={!bars.some((bar) => bar.values.some(Boolean))}
      columns={[t('adminDate'), ...series.map((part) => part.label)]}
      rows={bars.map((bar, index) => ({ label: data[index]!.date, values: bar.values }))}
    >
      <BarChart
        label={title}
        series={series}
        bars={bars}
        xLabel={t('adminDateUtc')}
        yLabel={t('adminRuns')}
      />
    </ChartFrame>
  );
}
