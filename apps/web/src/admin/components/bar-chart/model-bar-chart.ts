import type { ChartSeries } from '../../models/chart';

/** One bar: a value for each series, in series order. */
export interface Bar {
  label: string;
  values: number[];
  /** Draws a limit line over the bar. */
  limit?: number;
}

/** Supplies the data and the texts of a stacked bar chart. */
export interface BarChartProps {
  /** The accessible name of the graphic. */
  label: string;
  series: ChartSeries[];
  bars: Bar[];
  xLabel: string;
  yLabel: string;
  limitLabel?: string;
}

/** The drawing units of the chart and of its plot area. */
export const CHART_SIZE = { width: 640, height: 260, left: 56, top: 24, right: 8, bottom: 44 };

/** The labels under the axis that stay readable. */
export const MAX_X_LABELS = 7;
