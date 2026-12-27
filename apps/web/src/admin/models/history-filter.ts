import type { CatalogJobType } from '@filecab/contracts';

/** Selects the jobs of the history charts. Without a provider, all providers count. */
export interface HistoryFilter {
  type: CatalogJobType;
  provider?: string;
}
