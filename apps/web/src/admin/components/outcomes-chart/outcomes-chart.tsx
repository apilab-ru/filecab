import { useState } from 'react';
import { useTranslation } from '@filecab/library';
import { DEFAULT_PERIOD, PERIODS } from '../../models/chart';
import { OUTCOME_COLORS } from '../../models/chart-palette';
import { useJobDaily } from '../../use-admin';
import { BarChart } from '../bar-chart/bar-chart';
import { ChartFrame } from '../chart-frame/chart-frame';
import { NON_TITLE_OUTCOMES, OUTCOME_LABELS } from '../job-card/model-job-card';
import type { HistoryChartProps } from './model-outcomes-chart';

/** Charts the outcome counts of each day. */
export function OutcomesChart({ filter }: HistoryChartProps) {
  const { t } = useTranslation();
  const [days, setDays] = useState(DEFAULT_PERIOD);
  const daily = useJobDaily(filter, days);
  const data = daily.data?.days ?? [];
  const outcomes = (Object.keys(OUTCOME_LABELS) as (keyof typeof OUTCOME_LABELS)[]).filter(
    (outcome) => !NON_TITLE_OUTCOMES.includes(outcome) && data.some((day) => day.counts[outcome]),
  );
  const series = outcomes.map((outcome) => ({
    key: outcome,
    label: t(OUTCOME_LABELS[outcome]),
    color: OUTCOME_COLORS[outcome],
  }));
  const bars = data.map((day) => ({
    label: day.date.slice(5),
    values: outcomes.map((outcome) => day.counts[outcome] ?? 0),
  }));
  const title = t('adminChartOutcomes');

  return (
    <ChartFrame
      title={title}
      period={{ value: days, options: PERIODS, onChange: setDays }}
      pending={daily.isPending}
      error={daily.error}
      onRetry={() => void daily.refetch()}
      empty={!outcomes.length}
      columns={[t('adminDate'), ...series.map((part) => part.label)]}
      rows={bars.map((bar, index) => ({ label: data[index]!.date, values: bar.values }))}
    >
      <BarChart
        label={title}
        series={series}
        bars={bars}
        xLabel={t('adminDateUtc')}
        yLabel={t('adminTitles')}
      />
    </ChartFrame>
  );
}
