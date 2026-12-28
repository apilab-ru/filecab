import {
  CatalogJobType,
  type CatalogEnrichmentJob,
  type CatalogImportJob,
  type CatalogRefreshJob,
  type CatalogUpstreamMissing,
  type QuickMarkingJob,
  type QuickMarkingJobKind,
} from '@filecab/contracts';
import type { MessageKey } from '@filecab/library';

/** The latest job of one job type and provider. */
export type AdminJob =
  CatalogImportJob | CatalogRefreshJob | CatalogEnrichmentJob | QuickMarkingJob;

/** The status response of a job route. Only import statuses have the last two fields. */
export interface AdminJobStatus {
  job: AdminJob | null;
  nextRunAt?: string | null;
  upstreamMissing?: CatalogUpstreamMissing;
}

/** Names the jobs that the panel controls. */
export enum AdminJobTarget {
  TmdbImport = 'tmdb-import',
  SmotretImport = 'smotret-import',
  SmotretRefresh = 'smotret-refresh',
  Descriptions = 'descriptions',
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
} as const satisfies Record<AdminJobTarget, AdminJobDefinition>;
