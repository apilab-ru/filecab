import type { ChartRow } from '../../models/chart';

/** Supplies the values of a chart as a table. */
export interface ChartTableProps {
  columns: string[];
  rows: ChartRow[];
}
