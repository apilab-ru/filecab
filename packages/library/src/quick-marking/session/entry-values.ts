import { Category, ReleaseState, Status } from '@filecab/contracts';
import type { MarkEntryValues, MarkTitleFacts } from './models/mark-session-ports';

/** Tells what the marking rules know about one title or franchise member. */
export interface MarkTitleContext {
  category: Category;
  releaseState: ReleaseState | null;
  facts: MarkTitleFacts | undefined;
}

/** Returns true for a known episode count that can fill the progress. */
function knownCount(count: number | null | undefined): count is number {
  return typeof count === 'number' && count > 0;
}

/**
 * Returns the status of Seen. A film is Watched. A finished series is Watched. An airing series
 * and a series of unknown release state are Watching.
 */
export function seenStatus(context: MarkTitleContext): Status {
  if (context.category === Category.Films || context.releaseState === ReleaseState.Complete)
    return Status.Complete;

  return Status.Process;
}

/**
 * Returns the progress of a status. Watched gets the full known episode count. A series without
 * a known count and a Watching series get null, because the device never infers watched episodes.
 * Other statuses keep the default 0.
 */
function statusProgress(context: MarkTitleContext, status: Status): number | null {
  const film = context.category === Category.Films;
  const count = context.facts?.episodeCount;

  if (status === Status.Complete) {
    if (knownCount(count)) return count;

    return film ? 0 : null;
  }

  if (status === Status.Process && !film) return null;

  return 0;
}

/** Returns the entry fields of a library status. An existing score stays. */
export function statusEntryValues(
  context: MarkTitleContext,
  status: Status,
  previous: MarkEntryValues | null,
): MarkEntryValues {
  return { status, progress: statusProgress(context, status), rating: previous?.rating ?? 0 };
}

/** Returns the entry fields of Seen. An existing score stays. */
export function seenEntryValues(
  context: MarkTitleContext,
  previous: MarkEntryValues | null,
): MarkEntryValues {
  return statusEntryValues(context, seenStatus(context), previous);
}

/** Returns true when two entry states are the same. Null means no active entry. */
export function sameEntryValues(a: MarkEntryValues | null, b: MarkEntryValues | null): boolean {
  if (a === null || b === null) return a === b;

  return a.status === b.status && a.progress === b.progress && a.rating === b.rating;
}
