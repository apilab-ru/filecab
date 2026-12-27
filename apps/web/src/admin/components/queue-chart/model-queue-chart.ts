import type { CatalogImportQueueCategory } from '@filecab/contracts';
import type { MessageKey } from '@filecab/library';
import { CHART_COLORS } from '../../models/chart-palette';

/** Tells whether the queue counts can still change. */
export interface QueueChartProps {
  active: boolean;
}

/** The stacked parts of a queue bar. New releases are a part of the pending titles. */
export const QUEUE_PARTS = [
  { count: 'pending', label: 'adminQueuePending', color: CHART_COLORS.orange },
  { count: 'imported', label: 'adminQueueImported', color: CHART_COLORS.green },
  { count: 'skipped', label: 'adminQueueSkipped', color: CHART_COLORS.grey },
  { count: 'missing', label: 'adminQueueMissing', color: CHART_COLORS.vermillion },
] as const satisfies readonly {
  count: Exclude<keyof CatalogImportQueueCategory, 'category'>;
  label: MessageKey;
  color: string;
}[];
