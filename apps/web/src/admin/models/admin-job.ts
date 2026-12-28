import {
  CatalogJobType,
  type CatalogEnrichmentJob,
  type CatalogImportJob,
  type CatalogRefreshJob,
  type CatalogUpstreamMissing,
  type QuickMarkingJob,
  QuickMarkingJobKind,
} from '@filecab/contracts';
import type { MessageKey } from '@filecab/library';

/** The latest job of one job type and provider. */
export type AdminJob =
  CatalogImportJob | CatalogRefreshJob | CatalogEnrichmentJob | QuickMarkingJob;

/** The status response of a job route. Each job type has some of the optional fields. */
export interface AdminJobStatus {
  job: AdminJob | null;
  nextRunAt?: string | null;
  /** Kinopoisk requests of today. Only quick marking statuses have it, null for other jobs. */
  requestsToday?: number | null;
  upstreamMissing?: CatalogUpstreamMissing;
}

/** Names the jobs that the panel controls. */
export enum AdminJobTarget {
  TmdbImport = 'tmdb-import',
  SmotretImport = 'smotret-import',
  SmotretRefresh = 'smotret-refresh',
  Descriptions = 'descriptions',
  Shikimori = 'shikimori',
  QueueBuild = 'queue-build',
  TmdbVotes = 'tmdb-votes',
  TmdbDetails = 'tmdb-details',
  TmdbBefore1980 = 'tmdb-before-1980',
  KinopoiskVotes = 'kinopoisk-votes',
}

/** Describes the routes and texts of one job. */
export interface AdminJobDefinition {
  type: CatalogJobType;
  /** The description job takes no provider. */
  provider?: string;
  /** The `job` value of a quick marking job. Its routes take it in place of a provider. */
  job?: QuickMarkingJobKind;
  title: MessageKey;
  /** With it, the start asks for confirmation and shows this warning. */
  startWarning?: MessageKey;
  /** A job without a schedule. Its card shows no next start. */
  oneTime?: boolean;
}

export const ADMIN_JOBS = {
  [AdminJobTarget.TmdbImport]: {
    type: CatalogJobType.Import,
    provider: 'tmdb',
    title: 'adminJobTmdbImport',
    startWarning: 'adminStartTmdbWarning',
  },
  [AdminJobTarget.SmotretImport]: {
    type: CatalogJobType.Import,
    provider: 'smotret',
    title: 'adminJobSmotretImport',
    startWarning: 'adminStartSmotretWarning',
  },
  [AdminJobTarget.SmotretRefresh]: {
    type: CatalogJobType.Refresh,
    provider: 'smotret',
    title: 'adminJobSmotretRefresh',
    startWarning: undefined,
  },
  [AdminJobTarget.Descriptions]: {
    type: CatalogJobType.Enrichment,
    provider: undefined,
    title: 'adminJobDescriptions',
    startWarning: undefined,
  },
  [AdminJobTarget.Shikimori]: {
    type: CatalogJobType.QuickMarking,
    job: QuickMarkingJobKind.Shikimori,
    title: 'adminJobShikimori',
    startWarning: undefined,
  },
  [AdminJobTarget.QueueBuild]: {
    type: CatalogJobType.QuickMarking,
    job: QuickMarkingJobKind.QueueBuild,
    title: 'adminJobQueueBuild',
    startWarning: undefined,
  },
  [AdminJobTarget.TmdbVotes]: {
    type: CatalogJobType.QuickMarking,
    job: QuickMarkingJobKind.TmdbVotes,
    title: 'adminJobTmdbVotes',
    startWarning: 'adminStartTmdbVotesWarning',
    oneTime: true,
  },
  [AdminJobTarget.TmdbDetails]: {
    type: CatalogJobType.QuickMarking,
    job: QuickMarkingJobKind.TmdbDetails,
    title: 'adminJobTmdbDetails',
    startWarning: 'adminStartTmdbDetailsWarning',
    oneTime: true,
  },
  [AdminJobTarget.TmdbBefore1980]: {
    type: CatalogJobType.QuickMarking,
    job: QuickMarkingJobKind.TmdbBefore1980,
    title: 'adminJobTmdbBefore1980',
    startWarning: 'adminStartTmdbBefore1980Warning',
    oneTime: true,
  },
  [AdminJobTarget.KinopoiskVotes]: {
    type: CatalogJobType.QuickMarking,
    job: QuickMarkingJobKind.KinopoiskVotes,
    title: 'adminJobKinopoiskVotes',
    startWarning: undefined,
  },
} as const satisfies Record<AdminJobTarget, AdminJobDefinition>;
