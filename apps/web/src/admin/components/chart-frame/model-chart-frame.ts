import type { ReactNode } from 'react';
import type { ChartRow } from '../../models/chart';

/** Supplies the period control of a chart by day. */
export interface ChartPeriod {
  value: number;
  options: number[];
  onChange: (days: number) => void;
}

/** Supplies the texts, the data state and the two views of a chart. */
export interface ChartFrameProps {
  title: string;
  /** Missing for data that is not by day. */
  period?: ChartPeriod;
  pending: boolean;
  error: unknown;
  onRetry: () => void;
  empty: boolean;
  /** Tells that the data is not complete. */
  notice?: string;
  /** The headings of the table view. The first one names the row labels. */
  columns: string[];
  rows: ChartRow[];
  /** The graphic view. */
  children: ReactNode;
}
