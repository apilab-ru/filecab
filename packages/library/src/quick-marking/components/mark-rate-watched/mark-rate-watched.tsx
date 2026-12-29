import { useWorkspace } from '../../../hooks/use-workspace';
import { useRateEntry } from '../../mark-page/use-rate-entry';
import { MarkRatingRun } from '../mark-rating-run/mark-rating-run';
import { MarkRatingRunKind, unratedWatched } from '../mark-rating-run/model-mark-rating-run';
import type { MarkRateWatchedProps } from './model-mark-rate-watched';

/** Rates the unrated Watched entries of the whole library, the newest added first. */
export function MarkRateWatched({ onExit }: MarkRateWatchedProps) {
  const { state } = useWorkspace();
  const rate = useRateEntry();
  const entries = unratedWatched(state.rows.map(({ entry }) => entry)).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );

  return (
    <MarkRatingRun
      kind={MarkRatingRunKind.Watched}
      entries={entries}
      onRate={rate}
      onExit={onExit}
      onOpenLibrary={onExit}
    />
  );
}
