import './chart-frame.scss';

import { useId, useState } from 'react';
import { Button, Select } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { AdminError } from '../admin-error/admin-error';
import { ChartTable } from '../chart-table/chart-table';
import type { ChartFrameProps } from './model-chart-frame';

/** Frames a chart with its period control, its table view and its empty state. */
export function ChartFrame({
  title,
  period,
  pending,
  error,
  onRetry,
  empty,
  notice,
  columns,
  rows,
  children,
}: ChartFrameProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const [table, setTable] = useState(false);
  const ready = !pending && !error;

  return (
    <section className="chart-frame" aria-labelledby={titleId}>
      <header className="chart-frame__header">
        <h2 className="chart-frame__title" id={titleId}>
          {title}
        </h2>
        {period && (
          <Select
            aria-label={t('adminPeriod')}
            value={String(period.value)}
            options={period.options.map((days) => ({
              value: String(days),
              label: t('adminPeriodDays', { days }),
            }))}
            onValueChange={(value) => period.onChange(Number(value))}
          />
        )}
        <Button aria-pressed={table} onClick={() => setTable((shown) => !shown)}>
          {t('adminTableView')}
        </Button>
      </header>
      {ready && notice && <p className="chart-frame__message">{notice}</p>}
      {pending && <p className="chart-frame__message">{t('adminLoading')}</p>}
      {!!error && <AdminError error={error} onRetry={onRetry} />}
      {ready && empty && <p className="chart-frame__message">{t('adminChartEmpty')}</p>}
      {ready && !empty && (table ? <ChartTable columns={columns} rows={rows} /> : children)}
    </section>
  );
}
