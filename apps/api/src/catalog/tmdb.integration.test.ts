import {
  ApiErrorCode,
  CatalogImportOutcome,
  Category,
  Format,
  Granularity,
  Locale,
  Status,
  emptySnapshot,
  type Snapshot,
} from '@filecab/contracts';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CatalogImportEntryState } from '../catalog-import/models/catalog-import-entry-state';
import { validateEnvironment } from '../config/environment';
import { createDatabaseClient } from '../database/client';
import { LibraryMutationService } from '../library/mutation.service';
import { CatalogGenreResolver } from './catalog-genre-resolver';
import { CatalogIdentityService } from './catalog-identity.service';
import movieGenres from './fixtures/tmdb/genre-movie-list.json';
import tvGenres from './fixtures/tmdb/genre-tv-list.json';
import film from './fixtures/tmdb/movie-detail-empty-en-title.json';
import series from './fixtures/tmdb/tv-detail-series.json';
import { KinopoiskDevAdapter } from './kinopoisk-dev.adapter';
import { createTmdbAdapter } from './tmdb.registration';

const environment = validateEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
  TMDB_ENABLED: 'true',
  TMDB_ACCESS_TOKEN: 'fixture-token',
  CATALOG_POSTER_DIR: process.env.TMPDIR ?? '/tmp',
});

const database = createDatabaseClient(environment.databaseUrl);

const genres = new CatalogGenreResolver(database);

const identity = new CatalogIdentityService(database, genres);

const KINOPOISK_POSTER = 'https://fixture.svc.cdn.yandex.net/get-kinopoisk-image/1/600x900';

const SERIES_POSTER = 'https://image.tmdb.org/t/p/w342/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg';

/** The first of the TMDB IDs that only the parallel test uses. */
const PARALLEL_ID = 990_000_001;

const FIXTURE_IDS = [
  'tv/1399',
  'tv/1400',
  'tt0944947',
  'movie/1003596',
  'tt21357150',
  'kinopoisk-fixture-464963',
  'kinopoisk-fixture-other',
  '464963',
  '464964',
];

/** Removes the catalog items that the fixtures create. */
async function cleanUp(): Promise<void> {
  await database.catalogItem.deleteMany({
    where: { references: { some: { externalId: { in: FIXTURE_IDS } } } },
  });
  await database.catalogImportEntry.deleteMany({ where: { externalId: { in: FIXTURE_IDS } } });
  await database.providerRequestSlot.deleteMany({ where: { provider: 'tmdb' } });
  await database.providerPause.deleteMany({ where: { provider: 'tmdb' } });
}

beforeEach(cleanUp);

afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await cleanUp();
  await database.$disconnect();
});

/** Builds the registered adapter. TMDB answers every request with the given details in order. */
function adapterFor(...details: object[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(details.shift()))),
  );

  return createTmdbAdapter({ environment, identity, database })!;
}

/** Stores a Kinopoisk item with a poster and Russian data. */
function storeKinopoisk(
  references: Snapshot['references'],
  fields: Partial<Snapshot> = {},
  category = Category.Tv,
  granularity = Granularity.Series,
) {
  return identity.observe(category, granularity, {
    ...emptySnapshot(),
    titles: { ru: 'Игра престолов', en: 'Old English title' },
    descriptions: { ru: 'Описание Кинопоиска' },
    posterUrl: KINOPOISK_POSTER,
    posterUrlRu: KINOPOISK_POSTER,
    year: 2010,
    genres: ['drama'],
    format: Format.TvSeries,
    references: [{ source: 'kinopoisk', id: 'kinopoisk-fixture-464963' }, ...references],
    ...fields,
  });
}

describe('TMDB records in the catalog', () => {
  test('creates an item with a stored poster path, internal genres and the popularity', async () => {
    const adapter = adapterFor(film, { ...film, title: 'New title', genres: [{ id: 18 }] });
    const created = await adapter.readTitle('movie/1003596');

    if (!('record' in created)) throw new Error('The film was not stored');

    const { catalogId, snapshot } = created.record;

    expect(created.outcome).toBe(CatalogImportOutcome.Created);
    expect(snapshot.posterUrlRu).toBe(`/posters/${catalogId}.jpg`);
    expect(snapshot.genres).toEqual(['sci-fi', 'action-battle', 'adventure']);
    expect(await database.catalogItem.findUnique({ where: { id: catalogId } })).toMatchObject({
      popularity: 1570.7845,
      fetchedAt: created.fetchedAt,
      upstreamMissing: false,
    });

    expect(await adapter.readTitle('movie/1003596')).toMatchObject({
      outcome: CatalogImportOutcome.Refreshed,
      record: { catalogId, snapshot: { titles: { en: 'New title' }, genres: ['drama'] } },
    });
    expect(await database.providerRequestSlot.count({ where: { provider: 'tmdb' } })).toBe(2);
  });

  test.each([
    ['tmdb', 'tv/1399'],
    ['imdb', 'tt0944947'],
  ])('joins a Kinopoisk item by its %s reference and keeps its data', async (source, id) => {
    const stored = await storeKinopoisk([{ source, id }]);
    const adapter = adapterFor(series, { ...series, number_of_episodes: 80 });

    expect(await adapter.readTitle('tv/1399')).toMatchObject({
      outcome: CatalogImportOutcome.MatchedKinopoisk,
      record: {
        catalogId: stored.catalogId,
        snapshot: {
          titles: { ru: 'Игра престолов', en: 'Game of Thrones' },
          descriptions: { ru: 'Описание Кинопоиска', en: series.overview },
          posterUrl: SERIES_POSTER,
          posterUrlRu: KINOPOISK_POSTER,
          year: 2010,
          genres: ['drama'],
          episodeCount: 73,
        },
      },
    });

    const references = await database.catalogReference.findMany({
      where: { catalogId: stored.catalogId },
    });

    expect(references.map(({ externalId }) => externalId).sort()).toEqual([
      'kinopoisk-fixture-464963',
      'tt0944947',
      'tv/1399',
    ]);

    // The episode total is from TMDB, so a refresh updates it.
    expect(await adapter.readTitle('tv/1399')).toMatchObject({
      outcome: CatalogImportOutcome.Refreshed,
      record: { snapshot: { year: 2010, episodeCount: 80, posterUrlRu: KINOPOISK_POSTER } },
    });
  });

  test('keeps the other names of Kinopoisk and TMDB, whichever comes first', async () => {
    const kinopoiskNames = Array.from({ length: 50 }, (_, index) => `Kinopoisk name ${index}`);
    const detail = {
      ...series,
      alternative_titles: { results: [{ iso_3166_1: 'US', title: 'TMDB name', type: '' }] },
    };
    const { catalogId } = await storeKinopoisk([{ source: 'tmdb', id: 'tv/1399' }]);
    await database.catalogItem.update({
      where: { id: catalogId },
      data: { alternativeTitles: kinopoiskNames },
    });
    const storedNames = async () =>
      (await database.catalogItem.findUniqueOrThrow({ where: { id: catalogId } }))
        .alternativeTitles;

    await adapterFor(detail).readTitle('tv/1399');

    // The TMDB title replaces the English title, and the Kinopoisk title keeps its place in Russian.
    const names = ['Old English title', 'Игра Престолов', ...kinopoiskNames, 'TMDB name'];

    expect(await storedNames()).toEqual(names);

    const movie = {
      id: 464963,
      type: 'tv-series',
      externalId: { tmdb: 1399 },
      name: 'Main Kinopoisk title',
      names: [{ name: 'Later Kinopoisk name' }],
    };
    await new KinopoiskDevAdapter('https://api.poiskkino.dev', 'fixture-key', identity, async () =>
      Response.json(movie),
    ).details('464963');

    expect(await storedNames()).toEqual(expect.arrayContaining([...names, 'Later Kinopoisk name']));
  });

  test('fills the missing values of a Kinopoisk item', async () => {
    const stored = await storeKinopoisk([{ source: 'tmdb', id: 'tv/1399' }], {
      titles: {},
      descriptions: {},
      posterUrl: null,
      posterUrlRu: null,
      year: null,
      genres: [],
    });

    expect(await adapterFor(series).readTitle('tv/1399')).toMatchObject({
      record: {
        snapshot: {
          titles: { ru: 'Игра Престолов', en: 'Game of Thrones' },
          posterUrl: SERIES_POSTER,
          posterUrlRu: `/posters/${stored.catalogId}.jpg`,
          year: 2011,
          genres: ['fantasy', 'drama', 'action'],
        },
      },
    });
  });

  test('keeps the Kinopoisk poster when TMDB has none', async () => {
    await storeKinopoisk([{ source: 'tmdb', id: 'tv/1399' }]);

    expect(await adapterFor({ ...series, poster_path: null }).readTitle('tv/1399')).toMatchObject({
      record: { snapshot: { posterUrl: KINOPOISK_POSTER, posterUrlRu: KINOPOISK_POSTER } },
    });
  });

  test('does not merge a match of another category or of another TMDB record', async () => {
    const imdb = { source: 'imdb', id: 'tt0944947' };
    const wrongCategory = await storeKinopoisk([imdb], {}, Category.Films, Granularity.Film);
    const adapter = adapterFor(series, series, series);

    expect(await adapter.readTitle('tv/1399')).toEqual({ outcome: CatalogImportOutcome.Conflicts });
    await expect(adapter.details('tv/1399')).rejects.toMatchObject({ code: ApiErrorCode.Conflict });
    await database.catalogItem.delete({ where: { id: wrongCategory.catalogId } });

    const otherRecord = await storeKinopoisk([imdb, { source: 'tmdb', id: 'tv/1400' }]);

    expect(await adapter.readTitle('tv/1399')).toEqual({ outcome: CatalogImportOutcome.Conflicts });
    expect(
      await database.catalogItem.findUnique({ where: { id: otherRecord.catalogId } }),
    ).toMatchObject({ snapshot: otherRecord.snapshot, fetchedAt: null });
  });

  test('refreshes the item of the TMDB ID when another item owns the IMDb ID', async () => {
    const adapter = adapterFor({ ...series, external_ids: {} }, series);
    const created = await adapter.readTitle('tv/1399');
    const other = await identity.observe(Category.Tv, Granularity.Series, {
      ...emptySnapshot(),
      titles: { ru: 'Другая запись' },
      references: [
        { source: 'kinopoisk', id: 'kinopoisk-fixture-other' },
        { source: 'imdb', id: 'tt0944947' },
      ],
    });
    const refreshed = await adapter.readTitle('tv/1399');

    if (!('record' in created) || !('record' in refreshed))
      throw new Error('The series was not stored');

    expect(refreshed.outcome).toBe(CatalogImportOutcome.Refreshed);
    expect(refreshed.record.catalogId).toBe(created.record.catalogId);
    expect(refreshed.record.snapshot.references).toEqual([{ source: 'tmdb', id: 'tv/1399' }]);
    expect(
      await database.catalogReference.findUnique({
        where: { source_externalId: { source: 'imdb', externalId: 'tt0944947' } },
      }),
    ).toMatchObject({ catalogId: other.catalogId });
  });

  test('an IMDb lookup is a conflict when another item owns the ID', async () => {
    const adapter = adapterFor(
      { ...series, external_ids: {} },
      { movie_results: [], tv_results: [{ id: 1399 }] },
      { ...series, number_of_episodes: 80 },
    );
    const { catalogId } = await adapter.details('tv/1399');
    await identity.observe(Category.Tv, Granularity.Series, {
      ...emptySnapshot(),
      references: [
        { source: 'kinopoisk', id: 'kinopoisk-fixture-other' },
        { source: 'imdb', id: 'tt0944947' },
      ],
    });

    await expect(adapter.resolveReference('imdb', 'tt0944947')).rejects.toMatchObject({
      code: ApiErrorCode.Conflict,
    });
    expect(await database.catalogItem.findUnique({ where: { id: catalogId } })).toMatchObject({
      snapshot: { episodeCount: 80 },
    });
  });

  test('publishes a changed snapshot to a linked library entry one time', async () => {
    const user = await database.user.create({
      data: { id: randomUUID(), googleSubject: `tmdb-${randomUUID()}`, library: { create: {} } },
    });

    try {
      const adapter = adapterFor(series, series, { ...series, number_of_episodes: 80 });
      const { catalogId } = await adapter.details('tv/1399');
      await new LibraryMutationService(database).create(user.id, {
        entryId: randomUUID(),
        catalogId,
        category: Category.Tv,
        snapshot: emptySnapshot(),
        fields: { status: Status.Planned },
      });

      expect(await adapter.readTitle('tv/1399')).toMatchObject({ entries: 0 });
      expect(await adapter.readTitle('tv/1399')).toMatchObject({ entries: 1 });
    } finally {
      await database.user.delete({ where: { id: user.id } });
    }
  });

  test('a refused request stops the requests of every instance', async () => {
    const fetcher = vi.fn(
      async () => new Response('', { status: 429, headers: { 'retry-after': '30' } }),
    );
    vi.stubGlobal('fetch', fetcher);
    const [first, second] = [1, 2].map(() =>
      createTmdbAdapter({ environment, identity, database })!,
    );

    await expect(first!.readTitle('tv/1399')).rejects.toMatchObject({ retryAfterSeconds: 30 });

    const refused = await second!.readTitle('tv/1399').catch((error) => error);

    expect(refused).toMatchObject({ code: ApiErrorCode.RateLimited });
    // The rest of the cooldown. A comparison in another time zone gives hours.
    expect(refused.retryAfterSeconds).toBeGreaterThan(20);
    expect(refused.retryAfterSeconds).toBeLessThanOrEqual(30);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test('reads an item with a second TMDB reference again', async () => {
    const stored = await storeKinopoisk([
      { source: 'imdb', id: 'tt0944947' },
      { source: 'tmdb', id: 'tv/1399' },
      { source: 'tmdb', id: 'tv/1400' },
    ]);

    expect(await adapterFor(series).readTitle('tv/1399')).toMatchObject({
      record: { catalogId: stored.catalogId },
    });
  });

  test('a Kinopoisk search keeps the item of its own reference and the other results', async () => {
    const kinopoisk = await storeKinopoisk([{ source: 'kinopoisk', id: '464963' }]);
    const tmdb = await adapterFor({ ...series, external_ids: {} }).details('tv/1399');
    const docs = [
      { id: 464963, type: 'tv-series', externalId: { imdb: 'tt0944947', tmdb: 1399 } },
      { id: 464964, type: 'tv-series' },
    ];
    const adapter = new KinopoiskDevAdapter(
      'https://api.poiskkino.dev',
      'fixture-key',
      identity,
      async () => new Response(JSON.stringify({ page: 1, limit: 50, total: 2, docs })),
    );
    const { results } = await adapter.search({
      provider: 'kinopoisk',
      category: Category.Tv,
      locale: Locale.Ru,
      query: 'Fixture',
      page: 1,
      pageSize: 10,
    });

    expect(results).toHaveLength(2);
    expect(results[0]!.catalogId).toBe(kinopoisk.catalogId);
    expect(
      await database.catalogReference.findUnique({
        where: { source_externalId: { source: 'tmdb', externalId: 'tv/1399' } },
      }),
    ).toMatchObject({ catalogId: tmdb.catalogId });
  });

  test('finds the IDs of the titles that have the anime mark', async () => {
    const { catalogId } = await adapterFor(series).details('tv/1399');

    expect(await identity.animeIds('tmdb', ['tv/1399'])).toEqual(new Set());

    await database.catalogItem.update({ where: { id: catalogId }, data: { isAnime: true } });
    await adapterFor(series).readTitle('tv/1399');

    expect(await identity.animeIds('tmdb', ['tv/1399'])).toEqual(new Set(['tv/1399']));
  });

  test('leaves the items that TMDB no longer has out of the deliverable IDs', async () => {
    const { catalogId } = await adapterFor(series).details('tv/1399');

    expect(await identity.fetchedIds('tmdb', ['tv/1399'])).toEqual(
      new Map([['tv/1399', catalogId]]),
    );

    const entry = { source: 'tmdb', externalId: 'tv/1399' };
    await database.catalogImportEntry.create({
      data: { ...entry, category: Category.Tv, state: CatalogImportEntryState.Missing },
    });

    expect(await identity.fetchedIds('tmdb', ['tv/1399'])).toEqual(new Map());

    await database.catalogImportEntry.deleteMany({ where: entry });
    await database.catalogItem.update({
      where: { id: catalogId },
      data: { upstreamMissing: true },
    });

    expect(await identity.fetchedIds('tmdb', ['tv/1399'])).toEqual(new Map());
  });

  test('a Kinopoisk search counts no stored item of another category', async () => {
    await storeKinopoisk(
      [{ source: 'kinopoisk', id: '464963' }],
      {},
      Category.Films,
      Granularity.Film,
    );
    const docs = [464963, 464964].map((id) => ({ id, type: 'tv-series' }));
    const adapter = new KinopoiskDevAdapter(
      'https://api.poiskkino.dev',
      'fixture-key',
      identity,
      async () => new Response(JSON.stringify({ page: 1, limit: 50, total: 2, docs })),
    );
    const search = (page: number) =>
      adapter.search({
        provider: 'kinopoisk',
        category: Category.Tv,
        locale: Locale.Ru,
        query: 'Fixture',
        page,
        pageSize: 1,
      });
    const first = await search(1);

    expect(first.results[0]?.snapshot.references).toEqual([{ source: 'kinopoisk', id: '464964' }]);
    expect(first.hasMore).toBe(false);
    expect((await search(2)).results).toEqual([]);
  });

  test('stores more parallel records than the pool has connections with an empty genre cache', async () => {
    const fresh = new CatalogIdentityService(database, new CatalogGenreResolver(database));
    const ids = Array.from({ length: 20 }, (_, index) => `tv/${PARALLEL_ID + index}`);

    try {
      const records = await Promise.all(
        ids.map((id) =>
          fresh.observe(Category.Tv, Granularity.Series, {
            ...emptySnapshot(),
            genres: ['provider:tmdb:18'],
            references: [{ source: 'tmdb', id }],
          }),
        ),
      );

      expect(records.every(({ snapshot }) => snapshot.genres[0] === 'drama')).toBe(true);
    } finally {
      await database.catalogItem.deleteMany({
        where: { references: { some: { externalId: { in: ids } } } },
      });
    }
  });

  test('maps every genre of the TMDB dictionaries', async () => {
    for (const { id, name } of [...movieGenres.genres, ...tvGenres.genres])
      expect(await genres.resolve([`provider:tmdb:${id}`]), name).toHaveLength(1);
  });
});
