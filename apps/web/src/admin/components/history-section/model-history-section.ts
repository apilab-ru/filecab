import { CatalogJobType, CatalogProvider, QuickMarkingJobKind } from '@filecab/contracts';
import type { MessageKey } from '@filecab/library';

/** Selects all providers in the provider lists of the panel. */
export const ALL_PROVIDERS = 'all';

export const JOB_TYPE_LABELS = {
  [CatalogJobType.Import]: 'adminImports',
  [CatalogJobType.Refresh]: 'adminRefresh',
  [CatalogJobType.Enrichment]: 'adminDescriptions',
  [CatalogJobType.QuickMarking]: 'adminQuickMarking',
} as const satisfies Record<CatalogJobType, MessageKey>;

/** The providers that the history can select. The description job has no choice. */
export const HISTORY_PROVIDERS: Record<CatalogJobType, string[]> = {
  [CatalogJobType.Import]: [CatalogProvider.Tmdb, CatalogProvider.Smotret],
  [CatalogJobType.Refresh]: [CatalogProvider.Smotret],
  [CatalogJobType.Enrichment]: [],
  /** A quick marking job has a `job` value in place of the provider. */
  [CatalogJobType.QuickMarking]: Object.values(QuickMarkingJobKind),
};
