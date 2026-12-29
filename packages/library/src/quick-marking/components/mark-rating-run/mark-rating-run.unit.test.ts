import { Category, Status, type Entry } from '@filecab/contracts';
import { expect, test } from 'vitest';
import {
  ratingRunBack,
  ratingRunSaved,
  ratingRunSkipped,
  unratedWatched,
} from './model-mark-rating-run';

/** Builds an entry with the fields that the run reads. */
function entry(entryId: string, fields: Partial<Entry>): Entry {
  return {
    entryId,
    category: Category.Films,
    status: Status.Complete,
    rating: 0,
    deleted: false,
    ...fields,
  } as Entry;
}

test('Rate watched takes unrated Watched entries of all categories', () => {
  const entries = [
    entry('film', {}),
    entry('anime', { category: Category.Anime }),
    entry('rated', { rating: 7 }),
    entry('planned', { status: Status.Planned }),
    entry('deleted', { deleted: true }),
  ];

  expect(unratedWatched(entries).map((item) => item.entryId)).toEqual(['film', 'anime']);
});

test('keeps saved scores over Back and Skip', () => {
  const saved = ratingRunSaved({ index: 0, scores: {} }, 'film', 8);
  const skipped = ratingRunSkipped(saved);

  expect(skipped).toEqual({ index: 2, scores: { film: 8 } });
  expect(ratingRunBack(ratingRunBack(ratingRunBack(skipped)))).toEqual({
    index: 0,
    scores: { film: 8 },
  });
});
