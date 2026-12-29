import { Category, Format, ReleaseState, Status } from '@filecab/contracts';
import { expect, test } from 'vitest';
import { seenEntryValues } from './entry-values';

const SERIES = { format: Format.TvSeries, episodeCount: 24 };

test('Seen gives null progress to an ongoing series and to a series of unknown state', () => {
  for (const releaseState of [ReleaseState.Airing, null])
    expect(seenEntryValues({ category: Category.Tv, releaseState, facts: SERIES }, null)).toEqual({
      status: Status.Process,
      progress: null,
      rating: 0,
    });
});

test('Seen gives the full episode count to a finished series and keeps an existing score', () => {
  const previous = { status: Status.Planned, progress: 0, rating: 7 };

  expect(
    seenEntryValues(
      { category: Category.Tv, releaseState: ReleaseState.Complete, facts: SERIES },
      previous,
    ),
  ).toEqual({ status: Status.Complete, progress: 24, rating: 7 });
  expect(
    seenEntryValues(
      { category: Category.Anime, releaseState: ReleaseState.Complete, facts: undefined },
      null,
    ).progress,
  ).toBeNull();
});

test('Seen on a film is Watched whatever the release state', () => {
  expect(
    seenEntryValues({ category: Category.Films, releaseState: null, facts: undefined }, null),
  ).toEqual({ status: Status.Complete, progress: 0, rating: 0 });
});
