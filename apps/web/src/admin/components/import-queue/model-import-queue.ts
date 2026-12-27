import type { CatalogImportQueueCategory } from '@filecab/contracts';
import type { MessageKey } from '@filecab/library';

/** Tells whether the queue counts can still change. */
export interface ImportQueueProps {
  active: boolean;
}

/** The count columns of the queue table. */
export const QUEUE_COLUMNS = [
  { count: 'pending', label: 'adminQueuePending' },
  { count: 'imported', label: 'adminQueueImported' },
  { count: 'skipped', label: 'adminQueueSkipped' },
  { count: 'missing', label: 'adminQueueMissing' },
  { count: 'newReleasePending', label: 'adminQueueNewRelease' },
] as const satisfies readonly {
  count: Exclude<keyof CatalogImportQueueCategory, 'category'>;
  label: MessageKey;
}[];
