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

/** The names of the provider list values that have a localized name: the quick marking jobs. */
export const HISTORY_PROVIDER_LABELS = {
  [QuickMarkingJobKind.Shikimori]: 'adminJobShikimori',
  [QuickMarkingJobKind.QueueBuild]: 'adminJobQueueBuild',
  [QuickMarkingJobKind.TmdbVotes]: 'adminJobTmdbVotes',
  [QuickMarkingJobKind.TmdbDetails]: 'adminJobTmdbDetails',
  [QuickMarkingJobKind.TmdbBefore1980]: 'adminJobTmdbBefore1980',
  [QuickMarkingJobKind.KinopoiskVotes]: 'adminJobKinopoiskVotes',
} as const satisfies Record<QuickMarkingJobKind, MessageKey>;

/** Tells whether a provider list value has a localized name. */
export function hasProviderLabel(value: string): value is QuickMarkingJobKind {
  return value in HISTORY_PROVIDER_LABELS;
}
