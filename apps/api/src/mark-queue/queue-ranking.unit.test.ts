import { Category, MarkSubjectKind, ReleaseState } from '@filecab/contracts';
import { describe, expect, test } from 'vitest';
import { MARK_QUEUE_CATEGORY_CAPS, type QueueCandidate } from './models/queue-build';
import { buildCategoryQueue, categoryFactor } from './queue-ranking';

/** Builds a released catalog item without counts. */
function candidate(id: string, values: Partial<QueueCandidate> = {}): QueueCandidate {
  return {
    id,
    year: 2000,
    genreKeys: [],
    productionCountries: [],
    releaseState: null,
    releaseDate: null,
    released: true,
    isAdult: false,
    kind: null,
    tmdbVotes: null,
    kinopoiskVotes: null,
    shikimoriViewers: null,
    franchise: null,
    prequelIds: [],
    ...values,
  };
}

describe('category factor', () => {
  test('is the median ratio of the titles with both counts and at least 100 TMDB votes', () => {
    const factor = categoryFactor([
      candidate('a', { kinopoiskVotes: 200, tmdbVotes: 100 }),
      candidate('b', { kinopoiskVotes: 400, tmdbVotes: 100 }),
      candidate('c', { kinopoiskVotes: 600, tmdbVotes: 200 }),
      candidate('d', { kinopoiskVotes: 900, tmdbVotes: 100 }),
      // Too few TMDB votes and a missing Kinopoisk count do not count.
      candidate('e', { kinopoiskVotes: 99_000, tmdbVotes: 99 }),
      candidate('f', { tmdbVotes: 5_000 }),
    ]);

    expect(factor).toBe(3.5);
  });

  test('scales TMDB votes of titles without Kinopoisk votes', () => {
    const queue = buildCategoryQueue(Category.Films, [
      candidate('a', { kinopoiskVotes: 300, tmdbVotes: 100 }),
      candidate('b', { tmdbVotes: 200 }),
      candidate('c', { kinopoiskVotes: 500 }),
    ]);

    expect(queue.map((tile) => [tile.catalogId, tile.viewers])).toEqual([
      ['b', 600],
      ['c', 500],
      ['a', 300],
    ]);
  });
});

test('equal viewers rank by catalog ID, and the cap keeps the highest ranks', () => {
  const count = MARK_QUEUE_CATEGORY_CAPS[Category.Tv] + 2;
  const items = Array.from({ length: count }, (_, index) =>
    candidate(`id-${String(index).padStart(5, '0')}`, { kinopoiskVotes: index < 3 ? 10 : 5 }),
  ).reverse();
  const queue = buildCategoryQueue(Category.Tv, items);

  expect(queue).toHaveLength(MARK_QUEUE_CATEGORY_CAPS[Category.Tv]);
  expect(queue.slice(0, 4).map((tile) => [tile.rank, tile.catalogId])).toEqual([
    [1, 'id-00000'],
    [2, 'id-00001'],
    [3, 'id-00002'],
    [4, 'id-00003'],
  ]);
});

test('unreleased, adult, music, promo and titles without viewers stay out', () => {
  const queue = buildCategoryQueue(Category.Anime, [
    candidate('kept', { shikimoriViewers: 10 }),
    candidate('announced', { shikimoriViewers: 10, released: false }),
    candidate('adult', { shikimoriViewers: 10, isAdult: true }),
    candidate('music', { shikimoriViewers: 10, kind: 'music' }),
    candidate('promo', { shikimoriViewers: 10, kind: 'pv' }),
    candidate('none', { shikimoriViewers: 0 }),
  ]);

  expect(queue.map((tile) => tile.catalogId)).toEqual(['kept']);
});

describe('anime franchise', () => {
  const key = 'shikimori:naruto';
  const members = [
    candidate('movie', {
      franchise: key,
      kind: 'movie',
      year: 2004,
      releaseDate: '2004-08-21',
      shikimoriViewers: 900,
      genreKeys: ['action'],
    }),
    candidate('shippuden', {
      franchise: key,
      kind: 'tv',
      year: 2007,
      releaseDate: '2007-02-15',
      shikimoriViewers: 800,
      releaseState: ReleaseState.Complete,
      genreKeys: ['action', 'drama'],
      prequelIds: ['naruto', 'outside'],
    }),
    candidate('naruto', {
      franchise: key,
      kind: 'tv',
      year: 2002,
      releaseDate: '2002-10-03',
      shikimoriViewers: 700,
      genreKeys: ['comedy'],
    }),
    candidate('new', {
      franchise: key,
      kind: 'tv',
      year: 2027,
      releaseDate: '2027-01-01',
      released: false,
      releaseState: ReleaseState.Announced,
    }),
    candidate('clip', { franchise: key, kind: 'music', shikimoriViewers: 5_000 }),
    candidate('adult', { franchise: key, kind: 'ova', isAdult: true }),
  ];

  test('is one tile with the most popular series and the year of the first series', () => {
    const [tile, ...rest] = buildCategoryQueue(Category.Anime, members);

    expect(rest).toEqual([]);
    expect(tile).toMatchObject({
      subjectKind: MarkSubjectKind.Franchise,
      subjectId: key,
      catalogId: 'shippuden',
      year: 2002,
      viewers: 900,
      memberIds: ['naruto', 'movie', 'shippuden', 'new'],
      genreKeys: ['comedy', 'action', 'drama'],
      releaseState: ReleaseState.Complete,
      predecessorIds: ['outside'],
    });
  });

  test('a series with only a year still counts as the first series', () => {
    const early = candidate('early', { franchise: key, kind: 'tv', year: 1999 });
    const [tile] = buildCategoryQueue(Category.Anime, [...members, early]);

    expect(tile).toMatchObject({
      year: 1999,
      memberIds: ['early', 'naruto', 'movie', 'shippuden', 'new'],
    });
  });

  test('orders members of one year the same for every input order', () => {
    const [march, yearOnly, october] = [
      candidate('c', { franchise: key, year: 1998, releaseDate: '1998-03-01' }),
      candidate('b', { franchise: key, year: 1998 }),
      candidate('a', { franchise: key, year: 1998, releaseDate: '1998-10-01' }),
    ].map((item) => ({ ...item, shikimoriViewers: 1 }));
    const permutations = [
      [march!, yearOnly!, october!],
      [march!, october!, yearOnly!],
      [yearOnly!, march!, october!],
      [yearOnly!, october!, march!],
      [october!, march!, yearOnly!],
      [october!, yearOnly!, march!],
    ];

    for (const items of permutations) {
      const [tile] = buildCategoryQueue(Category.Anime, items);

      expect(tile?.memberIds).toEqual(['c', 'a', 'b']);
    }
  });

  test('without a released member gives no tile', () => {
    const unreleased = members.map((item) => ({ ...item, released: false }));

    expect(buildCategoryQueue(Category.Anime, unreleased)).toEqual([]);
  });

  test('without a series shows the most popular member and the first released year', () => {
    const special = candidate('special', { franchise: key, kind: 'special', year: 2009 });
    const [tile] = buildCategoryQueue(Category.Anime, [
      ...members.filter((item) => item.kind !== 'tv'),
      special,
    ]);

    expect(tile).toMatchObject({
      catalogId: 'movie',
      year: 2004,
      memberIds: ['movie', 'special'],
    });
  });

  test('with one title besides music and adult items is a standalone title', () => {
    const queue = buildCategoryQueue(
      Category.Anime,
      members.filter((item) => item.kind !== 'tv'),
    );

    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      subjectKind: MarkSubjectKind.Title,
      subjectId: 'movie',
      memberIds: [],
      viewers: 900,
    });
  });
});

test('films of a collection stay tiles with the earlier films as predecessors', () => {
  const key = 'tmdb-collection:1241';
  const queue = buildCategoryQueue(Category.Films, [
    candidate('first', { franchise: key, releaseDate: '2001-11-16', kinopoiskVotes: 30 }),
    candidate('third', { franchise: key, releaseDate: '2004-05-31', kinopoiskVotes: 10 }),
    candidate('second', { franchise: key, releaseDate: '2002-11-13', kinopoiskVotes: 20 }),
    // A film without votes is not a tile, but it is still an earlier film.
    candidate('short', { franchise: key, releaseDate: '2003-01-01' }),
  ]);

  expect(queue.map((tile) => [tile.subjectKind, tile.catalogId, tile.predecessorIds])).toEqual([
    [MarkSubjectKind.Title, 'first', []],
    [MarkSubjectKind.Title, 'second', ['first']],
    [MarkSubjectKind.Title, 'third', ['first', 'second', 'short']],
  ]);
});
