import {
  CatalogEnrichmentOutcome,
  CatalogImportJobKind,
  CatalogImportOutcome,
  CatalogImportPhase,
} from '@filecab/contracts';
import type { ReactNode } from 'react';
import type { AdminJobStatus } from '../../models/admin-job';
import type { MessageKey } from '@filecab/library';

/** Supplies the latest job of one job type and provider, with the actions of the card. */
export interface JobCardProps {
  title: string;
  /** Missing while the status loads. */
  status?: AdminJobStatus;
  /** The time of the latest status read. */
  now: number;
  /** The request failure or the actions. */
  children?: ReactNode;
}

export const KIND_LABELS = {
  [CatalogImportJobKind.Full]: 'adminKindFull',
  [CatalogImportJobKind.NewSeries]: 'adminKindNewSeries',
  [CatalogImportJobKind.DailyUpdate]: 'adminKindDailyUpdate',
} as const satisfies Record<CatalogImportJobKind, MessageKey>;

export const PHASE_LABELS = {
  [CatalogImportPhase.Discover]: 'adminPhaseDiscover',
  [CatalogImportPhase.List]: 'adminPhaseList',
  [CatalogImportPhase.Detail]: 'adminPhaseDetail',
  [CatalogImportPhase.Changes]: 'adminPhaseChanges',
  [CatalogImportPhase.NewTitles]: 'adminPhaseNewTitles',
  [CatalogImportPhase.Age]: 'adminPhaseAge',
  [CatalogImportPhase.Growth]: 'adminPhaseGrowth',
} as const satisfies Record<CatalogImportPhase, MessageKey>;

/** The outcomes of all job types. Refresh jobs use a subset of the import outcomes. */
export const OUTCOME_LABELS = {
  [CatalogImportOutcome.MatchedKinopoisk]: 'adminCountMatchedKinopoisk',
  [CatalogImportOutcome.Created]: 'adminCountCreated',
  [CatalogImportOutcome.SkippedAnime]: 'adminCountSkippedAnime',
  [CatalogImportOutcome.Conflicts]: 'adminCountConflicts',
  [CatalogImportOutcome.Failed]: 'adminCountFailed',
  [CatalogImportOutcome.Refreshed]: 'adminCountRefreshed',
  [CatalogImportOutcome.UpstreamMissing]: 'adminCountUpstreamMissing',
  [CatalogEnrichmentOutcome.Enriched]: 'adminCountEnriched',
  [CatalogEnrichmentOutcome.NotFound]: 'adminCountNotFound',
} as const satisfies Record<CatalogImportOutcome | CatalogEnrichmentOutcome, MessageKey>;
