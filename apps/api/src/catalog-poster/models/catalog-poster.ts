/** The states of a `CatalogPoster` row. */
export enum CatalogPosterState {
  Downloading = 'downloading',
  Stored = 'stored',
}

/** What started the download of a poster. */
export enum CatalogPosterOrigin {
  Worker = 'worker',
  Resolve = 'resolve',
}

/** The results of a resolve request or a worker download. */
export enum PosterOutcomeStatus {
  /** The file is in the store. */
  Stored = 'stored',
  /** The snapshot has an absolute Russia link, so no file is necessary. */
  Linked = 'linked',
  /** No usable poster: no item, no TMDB file, or a rejected file. */
  Unavailable = 'unavailable',
  /** The store has no space for the file: the cap, or the 80 % share of the worker. */
  Full = 'full',
  /** No free slot in time, another instance has the claim, or a temporary source failure. */
  Busy = 'busy',
  /** The TMDB image origin refused requests. All downloads wait. */
  Paused = 'paused',
}

/** The result of a resolve request or a worker download. */
export type PosterOutcome =
  | { status: PosterOutcomeStatus.Stored | PosterOutcomeStatus.Linked; link: string }
  | { status: PosterOutcomeStatus.Unavailable | PosterOutcomeStatus.Full }
  | { status: PosterOutcomeStatus.Busy | PosterOutcomeStatus.Paused; retryAfterSeconds: number };

/** The used and permitted bytes of the poster store. */
export interface PosterStoreSize {
  usedBytes: number;
  maxBytes: number;
  /** The worker stores no file above this total size. */
  workerMaxBytes: number;
}

/** A poster image that passed the source checks. */
export interface PosterImage {
  bytes: Uint8Array;
  contentType: string;
}
