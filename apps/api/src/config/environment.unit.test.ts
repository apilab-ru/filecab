import { tmpdir } from 'node:os';
import { describe, expect, test } from 'vitest';
import { EnvironmentValidationError, validateEnvironment } from './environment';

const base = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://user@localhost:5432/filecab_test',
  WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
};

const tmdb = {
  ...base,
  TMDB_ENABLED: 'true',
  TMDB_ACCESS_TOKEN: 'fixture-token',
  CATALOG_POSTER_DIR: tmpdir(),
};

/** Returns the invalid fields of a configuration. */
function invalidFields(env: Record<string, string>): string[] {
  try {
    validateEnvironment(env);
  } catch (error) {
    if (error instanceof EnvironmentValidationError) return error.fields;

    throw error;
  }

  return [];
}

describe('catalog import configuration', () => {
  test('requires the token and a writable poster directory only for an enabled TMDB', () => {
    expect(invalidFields(base)).toEqual([]);
    expect(invalidFields(tmdb)).toEqual([]);
    expect(invalidFields({ ...base, TMDB_ENABLED: 'true' })).toEqual([
      'CATALOG_POSTER_DIR',
      'TMDB_ACCESS_TOKEN',
    ]);

    for (const directory of ['relative/posters', `${tmpdir()}/filecab-missing-posters`])
      expect(invalidFields({ ...tmdb, CATALOG_POSTER_DIR: directory })).toEqual([
        'CATALOG_POSTER_DIR',
      ]);
  });

  test('reads the schedule time as UTC hours and minutes', () => {
    expect(
      validateEnvironment({ ...base, CATALOG_SCHEDULE_TIME_UTC: '07:45' }).catalog.schedule,
    ).toEqual({ enabled: false, hourUtc: 7, minuteUtc: 45 });

    for (const time of ['24:00', '7:45', '22'])
      expect(invalidFields({ ...base, CATALOG_SCHEDULE_TIME_UTC: time })).toEqual([
        'CATALOG_SCHEDULE_TIME_UTC',
      ]);
  });

  test('rejects values outside the limits and another image host', () => {
    expect(
      invalidFields({
        ...base,
        TMDB_IMPORT_DAILY_TITLES: '999',
        KINOPOISK_POSTER_SHARE: '101',
        TMDB_IMAGE_ORIGIN: 'https://images.example.com',
      }),
    ).toEqual(['KINOPOISK_POSTER_SHARE', 'TMDB_IMAGE_ORIGIN', 'TMDB_IMPORT_DAILY_TITLES']);
  });
});
