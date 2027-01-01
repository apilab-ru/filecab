import {
  CatalogEnrichmentOutcome,
  CatalogImportJobKind,
  CatalogImportOutcome,
  CatalogImportPhase,
  Category,
  QuickMarkingOutcome,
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
  /** Hides the next start of a job without a schedule. */
  oneTime?: boolean;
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

/**
 * The outcomes of all job types. Refresh jobs use a subset of the import outcomes. A quick marking
 * queue build counts its tiles by category.
 */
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
  [QuickMarkingOutcome.Updated]: 'adminCountUpdated',
  [QuickMarkingOutcome.Missing]: 'adminCountMissing',
  [QuickMarkingOutcome.Skipped]: 'adminCountSkipped',
  [QuickMarkingOutcome.Requests]: 'adminCountRequests',
  [Category.Anime]: 'adminCountAnime',
  [Category.Films]: 'adminCountFilms',
  [Category.Tv]: 'adminCountTv',
} as const satisfies Record<
  CatalogImportOutcome | CatalogEnrichmentOutcome | QuickMarkingOutcome | Category,
  MessageKey
>;

/** The categories of the queue size line of a queue build job, in display order. */
export const QUEUE_SIZE_CATEGORIES: readonly Category[] = [
  Category.Anime,
  Category.Films,
  Category.Tv,
];

/**
 * Counts that are not title outcomes. The outcomes chart, whose axis counts titles, leaves them
 * out. The job card shows the requests as a count and the category counts as the queue size.
 */
export const NON_TITLE_OUTCOMES: readonly string[] = [
  QuickMarkingOutcome.Requests,
  ...QUEUE_SIZE_CATEGORIES,
];
