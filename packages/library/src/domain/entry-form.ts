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
