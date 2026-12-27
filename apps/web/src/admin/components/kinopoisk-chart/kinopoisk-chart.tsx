import { useState } from 'react';
import { useTranslation } from '@filecab/library';
import { DEFAULT_PERIOD, PERIODS } from '../../models/chart';
import { CHART_COLORS } from '../../models/chart-palette';
import { periodStart } from '../../period';
import { usePosterStatus } from '../../use-admin';
import { BarChart } from '../bar-chart/bar-chart';
import { ChartFrame } from '../chart-frame/chart-frame';

/** The poster route returns the budgets of the last 30 days only. */
const BUDGET_PERIODS = PERIODS.filter((days) => days <= 30);

/** Charts the used Kinopoisk requests of each budget day against the limit. */
export function KinopoiskChart() {
  const { t } = useTranslation();
  const [days, setDays] = useState(DEFAULT_PERIOD);
  const posters = usePosterStatus();
  const start = periodStart(days);
  const data = (posters.data?.kinopoiskDays ?? []).filter((day) => day.date >= start);
  const title = t('adminChartKinopoisk');
  const used = t('adminRequestsUsed');
  const limit = t('adminRequestsLimit');

  return (
    <ChartFrame
      title={title}
      period={{ value: days, options: BUDGET_PERIODS, onChange: setDays }}
      pending={posters.isPending}
      error={posters.error}
      onRetry={() => void posters.refetch()}
      empty={!data.length}
      columns={[t('adminDate'), used, limit]}
      rows={data.map((day) => ({
        label: day.date,
        values: [day.requestsUsed, day.requestsLimit],
      }))}
    >
      <BarChart
        label={title}
        series={[{ key: 'used', label: used, color: CHART_COLORS.blue }]}
        bars={data.map((day) => ({
          label: day.date.slice(5),
          values: [day.requestsUsed],
          limit: day.requestsLimit,
        }))}
        xLabel={t('adminDateUtc')}
        yLabel={t('adminRequests')}
        limitLabel={limit}
      />
    </ChartFrame>
  );
}
