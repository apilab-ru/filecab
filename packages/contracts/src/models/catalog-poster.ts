/** Returns the Russia poster link of a resolve request: a Kinopoisk URL or a stored file path. */
export interface CatalogPosterResolveResponse {
  schemaVersion: 1;
  posterUrlRu: string;
}

/** The used and permitted bytes of the poster store. */
export interface CatalogPosterStoreUsage {
  usedBytes: number;
  maxBytes: number;
  /** The worker stores no file above this total size. */
  workerMaxBytes: number;
}

/** The numbers of poster rows. */
export interface CatalogPosterFileCounts {
  states: { downloading: number; stored: number };
  origins: { worker: number; resolve: number };
  pinned: number;
}

/** The Kinopoisk requests of one budget day. */
export interface CatalogKinopoiskBudget {
  requestsLimit: number;
  requestsUsed: number;
  posterRequests: number;
  exhausted: boolean;
  resetAt: string;
}

/** A budget day in the history. */
export interface CatalogKinopoiskDay extends CatalogKinopoiskBudget {
  /** The UTC date of the reset, YYYY-MM-DD. */
  date: string;
}

/** A pause that has not ended. */
export interface CatalogProviderPause {
  provider: string;
  pausedUntil: string;
}

/** The state of the poster worker and the poster store. */
export interface CatalogPosterAdminStatus {
  schemaVersion: 1;
  store: CatalogPosterStoreUsage;
  files: CatalogPosterFileCounts;
  lastRunAt: string | null;
  nextRunAt: string | null;
  kinopoiskToday: CatalogKinopoiskBudget | null;
  /** The last 30 days, oldest first. */
  kinopoiskDays: CatalogKinopoiskDay[];
  pauses: CatalogProviderPause[];
}
