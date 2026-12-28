import { ReleaseState } from '@filecab/contracts';
import { expect, test } from 'vitest';
import ended from './fixtures/quick-marking-tmdb-tv-ended.json';
import inProduction from './fixtures/quick-marking-tmdb-tv-in-production.json';
import returning from './fixtures/quick-marking-tmdb-tv-returning.json';
import type { TmdbDetailDto } from './tmdb.dto';
import { TmdbKind } from './tmdb.models';
import { tmdbFeatureFields } from './tmdb.normalization';

const NOW = new Date('2026-12-28T12:00:00Z');

/** Maps a partial detail. */
function fields(detail: object, kind = TmdbKind.Tv) {
  return tmdbFeatureFields(kind, detail as TmdbDetailDto, NOW);
}

test('maps the TV states of the recorded details', () => {
  expect(fields(ended.body)).toMatchObject({
    releaseState: ReleaseState.Complete,
    tmdbVotes: 19417,
  });
  expect(fields(returning.body).releaseState).toBe(ReleaseState.Airing);
  // In Production, but the first air date is in the future.
  expect(fields(inProduction.body)).toMatchObject({
    releaseState: ReleaseState.Announced,
    tmdbVotes: 0,
  });
});

test('maps planned, undated, canceled and pilot series', () => {
  const past = { first_air_date: '2020-01-01' };

  expect(fields({ status: 'Planned', ...past }).releaseState).toBe(ReleaseState.Announced);
  expect(fields({ status: 'Returning Series', first_air_date: '' }).releaseState).toBe(
    ReleaseState.Announced,
  );
  expect(fields({ status: 'Canceled' }).releaseState).toBe(ReleaseState.Complete);
  expect(fields({ status: 'Pilot', ...past }).releaseState).toBe(ReleaseState.Airing);
  expect(fields(past).releaseState).toBeUndefined();
});

test('gives a film its collection key, countries and release date', () => {
  const film = {
    status: 'Released',
    release_date: '2001-11-16',
    belongs_to_collection: { id: 1241 },
    production_countries: [{ iso_3166_1: 'GB' }, { iso_3166_1: 'US' }],
  };

  expect(fields(film, TmdbKind.Movie)).toEqual({
    franchise: 'tmdb-collection:1241',
    productionCountries: ['GB', 'US'],
    releaseDate: new Date('2001-11-16'),
  });
});

test('leaves out missing values, so that the stored ones stay', () => {
  expect(
    fields(
      { release_date: '', belongs_to_collection: null, production_countries: [] },
      TmdbKind.Movie,
    ),
  ).toEqual({});
});
