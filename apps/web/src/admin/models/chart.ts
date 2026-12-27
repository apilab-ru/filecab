import type { ReactNode } from 'react';

/** The periods that a chart by day can show, in days. */
export const PERIODS = [7, 30, 90];

export const DEFAULT_PERIOD = 30;

/** One stacked part of the bars, with its color. */
export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

/** One row of the table view. */
export interface ChartRow {
  label: string;
  values: ReactNode[];
}
