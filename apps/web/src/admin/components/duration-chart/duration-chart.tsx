import { useState } from 'react';
import { useInterfacePreferences, useTranslation } from '@filecab/library';
import { formatDateTime } from '../../format';
import { DEFAULT_PERIOD, PERIODS } from '../../models/chart';
import { CHART_COLORS } from '../../models/chart-palette';
import { useJobRuns } from '../../use-admin';
import { BarChart } from '../bar-chart/bar-chart';
import { ChartFrame } from '../chart-frame/chart-frame';
import type { HistoryChartProps } from '../outcomes-chart/model-outcomes-chart';

/** Charts the duration of each finished run, with the newest run on the right. */
export function DurationChart({ filter }: HistoryChartProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const [days, setDays] = useState(DEFAULT_PERIOD);
  const runs = useJobRuns(filter, days);
  const finished = (runs.data?.runs ?? [])
    .flatMap(({ createdAt, durationSeconds }) =>
      durationSeconds === null
        ? []
        : [{ createdAt, minutes: Math.round(durationSeconds / 6) / 10 }],
    )
    .reverse();
  const title = t('adminChartDuration');
  const minutes = t('adminMinutes');

  return (
    <ChartFrame
      title={title}
      period={{ value: days, options: PERIODS, onChange: setDays }}
      pending={runs.isPending}
      error={runs.error}
      onRetry={() => void runs.refetch()}
      empty={!finished.length}
      notice={
        runs.data?.truncated
          ? t('adminChartTruncated', { total: runs.data.runs.length })
          : undefined
      }
      columns={[t('adminStarted'), minutes]}
      rows={finished.map((run) => ({
        label: formatDateTime(run.createdAt, locale),
        values: [run.minutes],
      }))}
    >
      <BarChart
        label={title}
        series={[{ key: 'minutes', label: minutes, color: CHART_COLORS.blue }]}
        bars={finished.map((run) => ({ label: run.createdAt.slice(5, 10), values: [run.minutes] }))}
        xLabel={t('adminStarted')}
        yLabel={minutes}
      />
    </ChartFrame>
  );
}
