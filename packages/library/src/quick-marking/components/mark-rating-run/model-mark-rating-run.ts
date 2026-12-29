import { Status, type Entry } from '@filecab/contracts';

/** Selects which entries a rating run shows. */
export enum MarkRatingRunKind {
  /** Rate watched: every unrated Watched entry of the library. */
  Watched = 'watched',
  /** Rate added: the entries that a marking session added. */
  Added = 'added',
}

/** Configures one rating run. */
export interface MarkRatingRunProps {
  kind: MarkRatingRunKind;
  /** The entries of the run. The run keeps the list that it got first. */
  entries: Entry[];
  /** Saves the score with the current entry version. False or a rejection means a failed write. */
  onRate: (entryId: string, rating: number) => Promise<boolean>;
  onExit: () => void;
  onOpenLibrary: () => void;
}

/** The position of a run and the scores that it saved. */
export interface MarkRatingRunState {
  index: number;
  /** The saved scores by entry ID. */
  scores: Record<string, number>;
}

/**
 * Returns the unrated Watched entries of all categories. The library menu counts them and Rate
 * watched shows them.
 */
export function unratedWatched(entries: Entry[]): Entry[] {
  return entries.filter(
    (entry) => !entry.deleted && entry.status === Status.Complete && entry.rating === 0,
  );
}

/** Keeps a saved score and opens the next title. */
export function ratingRunSaved(
  state: MarkRatingRunState,
  entryId: string,
  rating: number,
): MarkRatingRunState {
  return { index: state.index + 1, scores: { ...state.scores, [entryId]: rating } };
}

/** Opens the next title and leaves the score of the current one unchanged. */
export function ratingRunSkipped(state: MarkRatingRunState): MarkRatingRunState {
  return { ...state, index: state.index + 1 };
}

/** Opens the previous title. */
export function ratingRunBack(state: MarkRatingRunState): MarkRatingRunState {
  return { ...state, index: Math.max(0, state.index - 1) };
}
