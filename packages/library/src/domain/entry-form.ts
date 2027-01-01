import { Status } from '@filecab/contracts';

const SOURCE_PROTOCOLS = new Set(['http:', 'https:']);

/** Statuses of a title that the owner has not started. Progress replaces them with Watching. */
const NOT_STARTED = new Set<Status | null>([null, Status.Planned]);

/** Accepts only absolute HTTP and HTTPS viewing links. */
export function isViewingUrl(value: string) {
  try {
    return SOURCE_PROTOCOLS.has(new URL(value).protocol);
  } catch {
    return false;
  }
}

/**
 * Returns the fields of a progress change. Progress above 0 on an entry with no status or Planned
 * also sets Watching, because the owner has started the title.
 */
export function progressChange(
  status: Status | null,
  progress: number,
): { progress: number; status?: Status } {
  return progress > 0 && NOT_STARTED.has(status)
    ? { progress, status: Status.Process }
    : { progress };
}

/**
 * Returns the fields of a status change. Watched with a known episode total also fills the
 * progress, because the owner has seen every episode.
 */
export function statusChange(
  status: Status | null,
  total: number | null,
): { status: Status | null; progress?: number } {
  return status === Status.Complete && total !== null && total > 0
    ? { status, progress: total }
    : { status };
}

/**
 * Returns the fields of a rating change. A score on a Planned entry also sets Watched, with the
 * progress of that status change, because the owner rates a title after they have seen it.
 */
export function ratingChange(
  status: Status | null,
  rating: number,
  total: number | null,
): { rating: number; status?: Status | null; progress?: number } {
  return rating > 0 && status === Status.Planned
    ? { rating, ...statusChange(Status.Complete, total) }
    : { rating };
}
