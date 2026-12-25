/** Selects the poster link that the client loads first. */
export enum PosterMode {
  Global = 'global',
  Russia = 'russia',
}

/** The progress of the one resolve request of a catalog item in this session. */
export enum PosterResolveStatus {
  Pending = 'pending',
  /** The server answered 202, and the client waits for its one repeat. */
  Queued = 'queued',
  Resolved = 'resolved',
  /** The server has no poster for the item, or the client limit is reached. */
  Unavailable = 'unavailable',
  /** The request failed, or the server still has the download in its queue after the repeat. */
  Failed = 'failed',
}

/** The state of one resolve request. A resolved request has the new Russia link. */
export type PosterResolution =
  | { status: PosterResolveStatus.Pending }
  | { status: PosterResolveStatus.Queued }
  | { status: PosterResolveStatus.Unavailable }
  | { status: PosterResolveStatus.Failed }
  | { status: PosterResolveStatus.Resolved; link: string };

/** The poster links of a snapshot. Older servers do not send `posterUrlRu`. */
export interface PosterSnapshot {
  posterUrl: string | null;
  posterUrlRu?: string | null;
}

/** The link to load now. `attempt` changes when the same link must load again. */
export interface PosterSelection {
  link: string | null;
  attempt: number;
}
