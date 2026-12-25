import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ApiErrorCode,
  Category,
  CatalogProvider,
  Format,
  Granularity,
  Locale,
  emptySnapshot,
  type CatalogSearchRequest,
  type CatalogSearchResponse,
  type Snapshot,
} from '@filecab/contracts';
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CatalogCacheService } from '../catalog/catalog-cache.service';
import { CatalogGenreResolver } from '../catalog/catalog-genre-resolver';
import { CatalogIdentityService } from '../catalog/catalog-identity.service';
import { CatalogSearchService, type CatalogSearchAdapter } from '../catalog/catalog-search.service';
import { createDatabaseClient } from '../database/client';
import { ApiException } from '../http/api-error';
import { LocalCatalogSearchService } from './local-catalog-search.service';
import { LOCAL_CATALOG_PROVIDER } from './model-local-catalog-search';
import { findLocalCatalogItems } from './local-catalog-query';

vi.mock('@sentry/nestjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }));

const database = createDatabaseClient(process.env.DATABASE_URL!);
const identity = new CatalogIdentityService(database, new CatalogGenreResolver(database));
const ids = new Set<string>();

/** The provider page of a test, or the failure that the provider reports. */
const providerSearch = vi.fn<CatalogSearchAdapter['search']>();

/** Creates the local search with the wired adapters. */
function localSearch(adapters: CatalogSearchAdapter[] = []): LocalCatalogSearchService {
  const cache = new CatalogCacheService(database, 3600);

  return new LocalCatalogSearchService(database, new CatalogSearchService(adapters, cache));
}

/** Creates the default provider of films with the recorded search of the test. */
function tmdbAdapter(): CatalogSearchAdapter {
  return {
    schemaVersion: 1,
    capability: {
      provider: CatalogProvider.Tmdb,
      categories: [Category.Films],
      operations: ['search'],
      filters: [],
      ordering: [],
      referenceSources: [],
      languages: [Locale.En, Locale.Ru],
    },
    search: providerSearch,
  };
}

/** Stores a catalog item through the identity service, as an import does. */
async function store(
  titles: Snapshot['titles'],
  options: {
    category?: Category;
    names?: string[];
    popularity?: number;
    fields?: Partial<Snapshot>;
  } = {},
) {
  const record = await identity.observe(
    options.category ?? Category.Films,
    Granularity.Film,
    {
      ...emptySnapshot(),
      titles,
      ...options.fields,
      references: [{ source: 'fixture', id: randomUUID() }],
    },
    options.names,
    options.popularity === undefined ? {} : { popularity: options.popularity },
  );
  ids.add(record.catalogId);

  return record;
}

/** Builds a search request for films. */
function request(query: string, fields: Partial<CatalogSearchRequest> = {}): CatalogSearchRequest {
  return { category: Category.Films, query, locale: Locale.Ru, page: 1, pageSize: 20, ...fields };
}

/** Returns the catalog IDs of a result page. */
function resultIds(response: CatalogSearchResponse): string[] {
  return response.results.map((result) => result.catalogId);
}

/** Removes the items and the cached provider pages of a test. */
async function clean() {
  await database.catalogItem.deleteMany({ where: { id: { in: [...ids] } } });
  await database.catalogSearchCache.deleteMany({ where: { provider: CatalogProvider.Tmdb } });
  ids.clear();
}

beforeEach(() => {
  providerSearch.mockReset();
});

afterEach(clean);

afterAll(async () => {
  await database.$disconnect();
});

test.each([
  ['a Russian title', 'Зюмбокрыл'],
  ['an English title in another case', 'ZUMBOWING'],
  ['е for ё', 'пелтый'],
  ['ё for е', 'зюмбокрёл'],
  ['the start of a word inside a title', 'пел'],
  ['a word of one letter', 'п зюмбокрыл'],
  ['a word after a hyphen', 'квазифлог'],
  ['words in another order', 'пёлтый зюмбокрыл'],
  ['one wrong letter', 'зюмбакрыл'],
  ['one missing letter', 'zumbwing'],
  ['a letter with an accent', 'zümbowing'],
  ['another name', 'фырбуляндия'],
  ['punctuation around the words', '«Зюмбокрыл», (пёлтый)!'],
])('a search finds %s', async (_case, query) => {
  const item = await store(
    { ru: 'Зюмбокрыл пёлтый', en: 'Zumbowing the Pre-Quazyflog', ja: 'Пре-квазифлог' },
    { names: ['Фырбуляндия'] },
  );

  const response = await localSearch().search(request(query));

  expect(resultIds(response)).toEqual([item.catalogId]);
  expect(response).toMatchObject({ page: 1, total: 1, hasMore: false, locale: Locale.Ru });
  expect(response.results[0]).toEqual({
    schemaVersion: 1,
    catalogId: item.catalogId,
    category: Category.Films,
    granularity: Granularity.Film,
    snapshot: item.snapshot,
  });
});

test('a search needs all words, and pattern characters do not match other text', async () => {
  await store({ en: 'Zumbowing Quazyflog' });
  const search = localSearch();

  for (const query of ['zumbowing brelkity', '%', '_', '.*', 'z%g', 'zumbo.*flog', "'; --"])
    expect(await search.search(request(query))).toMatchObject({ results: [], total: 0 });
});

test.each([
  ['作品・猫', '猫'],
  ['「猫」作品', '猫'],
  ['らき☆すた', 'すた'],
  ['作品　猫', '猫'],
])('a one-word query finds a word after non-ASCII punctuation in %s', async (title, query) => {
  const item = await store({ ja: title });

  expect(resultIds(await localSearch().search(request(query)))).toContain(item.catalogId);
});

test('punctuation keeps the full-name rank, and two names do not join to one name', async () => {
  const joined = await store({ ja: '猫魚・犬鳥' });
  const separate = await store({ ja: '猫魚', en: '犬鳥' }, { popularity: 900 });
  const spaced = await store({ ja: '猫魚\n犬鳥 続' }, { popularity: 800 });
  const search = localSearch();

  for (const query of ['猫魚・犬鳥', '猫魚 犬鳥', '「猫魚」　犬鳥'])
    expect(resultIds(await search.search(request(query)))).toEqual([
      joined.catalogId,
      spaced.catalogId,
      separate.catalogId,
    ]);
});

test('the separator migration rebuilds the search text of existing items', async () => {
  const item = await store({ ja: '作品・猫', en: 'Zumbowing' }, { names: ['Le «Chat»'] });
  const where = { id: item.catalogId };
  const { searchText } = await database.catalogItem.findUniqueOrThrow({ where });
  await database.catalogItem.update({ where, data: { searchText: '作品・猫\nzumbowing' } });

  const migration = readFileSync(
    resolve(
      __dirname,
      '../../prisma/migrations/20261224030000_search_text_separators/migration.sql',
    ),
    'utf8',
  );
  await database.$executeRawUnsafe(migration.slice(migration.indexOf('UPDATE "CatalogItem"')));

  expect(searchText.split('\n').sort()).toEqual(['le <<chat>>', 'zumbowing', '作品 猫']);
  expect((await database.catalogItem.findUniqueOrThrow({ where })).searchText).toBe(searchText);
});

test('a search returns only the category and the filtered items', async () => {
  const film = await store(
    { en: 'Zumbowing' },
    { fields: { year: 1999, format: Format.Movie, genres: [] } },
  );
  const special = await store(
    { en: 'Zumbowing' },
    { fields: { year: 2005, format: Format.Special } },
  );
  const undated = await store({ en: 'Zumbowing' });
  await store({ en: 'Zumbowing' }, { category: Category.Tv });
  const search = localSearch();
  const found = async (filters?: CatalogSearchRequest['filters']) =>
    resultIds(await search.search(request('zumbowing', { filters }))).sort();

  expect(await found()).toEqual([film.catalogId, special.catalogId, undated.catalogId].sort());
  expect(await found({ yearFrom: 1999, yearTo: 1999 })).toEqual([film.catalogId]);
  expect(await found({ yearFrom: 2000 })).toEqual([special.catalogId]);
  expect(await found({ format: Format.Movie })).toEqual([film.catalogId]);
});

test('local search rejects options that it does not advertise', async () => {
  const search = localSearch([tmdbAdapter()]);
  const rejected: Partial<CatalogSearchRequest>[] = [
    { filters: { genres: 'comedy' } },
    { filters: { constructor: 1 } },
    { filters: { yearFrom: '1999' } },
    { filters: { format: 'vhs' } },
    { order: 'popularity-desc' },
    { order: 'year' },
  ];

  for (const fields of rejected)
    await expect(search.search(request('zumbowing', fields))).rejects.toMatchObject({
      code: ApiErrorCode.ValidationError,
    });

  expect(providerSearch).not.toHaveBeenCalled();
});

test('the order is match rank, popularity with nulls last and catalog ID', async () => {
  const typo = await store({ en: 'Zumbawing' }, { popularity: 900 });
  const inside = await store({ en: 'The Zumbowing' }, { popularity: 800 });
  const start = await store({ en: 'Zumbowing Returns' }, { popularity: 700 });
  const unknown = [await store({ en: 'Zumbowing' }), await store({ en: 'Zumbowing' })];
  const low = await store({ en: 'Zumbowing' }, { popularity: 1 });
  const high = await store({ en: 'Other', ru: 'Zumbowing' }, { popularity: 5 });
  const expected = [
    high.catalogId,
    low.catalogId,
    ...unknown.map((item) => item.catalogId).sort(),
    start.catalogId,
    inside.catalogId,
    typo.catalogId,
  ];
  const search = localSearch();

  expect(resultIds(await search.search(request('zumbowing')))).toEqual(expected);

  const pages = await Promise.all(
    [1, 2, 3, 4].map((page) => search.search(request('zumbowing', { page, pageSize: 3 }))),
  );
  expect(pages.flatMap(resultIds)).toEqual(expected);
  expect(pages.map((page) => page.hasMore)).toEqual([true, true, false, false]);
  expect(pages.map((page) => page.total)).toEqual([7, 7, 7, 7]);
});

test('a selected order sorts by year, displayed title or provider rating, with gaps last', async () => {
  const rating = (value: number) => ({
    value,
    scale: 10,
    provenance: { source: 'fixture', retrievedAt: '2026-01-01T00:00:00.000Z', verified: true },
  });
  const old = await store(
    { ru: 'Бета', en: 'Zumbowing beta' },
    { popularity: 3, fields: { year: 11, providerRatings: [rating(9)] } },
  );
  const recent = await store(
    { ru: 'альфа', en: 'Zumbowing gamma' },
    { popularity: 2, fields: { year: 12, providerRatings: [rating(4)] } },
  );
  const unknown = await store({ ja: 'ズンボウィング', en: 'Zumbowing alpha' }, { popularity: 1 });
  const search = localSearch();
  const sorted = async (order: string, fields: Partial<CatalogSearchRequest> = {}) =>
    resultIds(await search.search(request('zumbowing', { order, ...fields })));

  expect(await sorted('year-asc')).toEqual([old, recent, unknown].map((item) => item.catalogId));
  expect(await sorted('year-desc')).toEqual([recent, old, unknown].map((item) => item.catalogId));
  expect(await sorted('rating-desc')).toEqual([old, recent, unknown].map((item) => item.catalogId));
  expect(await sorted('rating-asc')).toEqual([recent, old, unknown].map((item) => item.catalogId));
  // The Russian order compares Russian titles without case and puts Cyrillic before Latin. The
  // title without a Russian name sorts by its English name.
  expect(await sorted('title-asc')).toEqual([recent, old, unknown].map((item) => item.catalogId));
  expect(await sorted('title-asc', { locale: Locale.En })).toEqual(
    [unknown, old, recent].map((item) => item.catalogId),
  );
  expect(await sorted('title-desc', { locale: Locale.En })).toEqual(
    [recent, old, unknown].map((item) => item.catalogId),
  );
  // A blank query takes the order too, and the pages continue it.
  const pages = await Promise.all(
    [1, 2].map((page) =>
      search.search(
        request(' ', {
          order: 'year-desc',
          page,
          pageSize: 1,
          filters: { yearFrom: 11, yearTo: 12 },
        }),
      ),
    ),
  );
  expect(pages.flatMap(resultIds)).toEqual([recent, old].map((item) => item.catalogId));
});

test('the sort migration fills the sort columns of existing items', async () => {
  const item = await store(
    { ja: 'ズンボウィング', 'ja-Latn': 'Zunbouingu', ru: 'Зумбовинг' },
    {
      fields: {
        providerRatings: [
          {
            value: 8,
            scale: 10,
            provenance: { source: 'a', retrievedAt: '2026-01-01T00:00:00.000Z', verified: true },
          },
          {
            value: 3,
            scale: 5,
            provenance: { source: 'b', retrievedAt: '2026-01-01T00:00:00.000Z', verified: true },
          },
        ],
      },
    },
  );
  const where = { id: item.catalogId };
  const select = { titleEn: true, titleRu: true, providerRating: true };
  const written = await database.catalogItem.findUniqueOrThrow({ where, select });
  await database.catalogItem.update({
    where,
    data: { titleEn: null, titleRu: null, providerRating: null },
  });

  const migration = readFileSync(
    resolve(__dirname, '../../prisma/migrations/20261225000000_catalog_sort_columns/migration.sql'),
    'utf8',
  );
  const backfill = migration.slice(migration.indexOf('UPDATE "CatalogItem"'));
  await database.$executeRawUnsafe(backfill.slice(0, backfill.indexOf(';') + 1));

  expect(written).toEqual({ titleEn: 'Zunbouingu', titleRu: 'Зумбовинг', providerRating: 7 });
  expect(await database.catalogItem.findUniqueOrThrow({ where, select })).toEqual(written);
});

test('a very long title is stored with a shorter sort title', async () => {
  const title = 'Зумбовинг '.repeat(400);
  const item = await store({ ru: title, en: title });
  const { titleEn, titleRu } = await database.catalogItem.findUniqueOrThrow({
    where: { id: item.catalogId },
  });

  expect([titleEn, titleRu]).toEqual([title.slice(0, 256), title.slice(0, 256)]);
});

test('hasMore is false when the last page is full', async () => {
  await store({ en: 'Zumbowing' });
  await store({ en: 'Zumbowing' });

  expect(await localSearch().search(request('zumbowing', { pageSize: 2 }))).toMatchObject({
    hasMore: false,
    total: 2,
  });
});

test('a blank query lists the category by popularity', async () => {
  const fields = { year: 7 };
  const low = await store({ en: 'Zumbowing' }, { popularity: 1, fields });
  const high = await store({ en: 'Brelkity' }, { popularity: 2, fields });
  const response = await localSearch().search(
    request('  ', { pageSize: 1, filters: { yearFrom: 7, yearTo: 7 } }),
  );

  expect(resultIds(response)).toEqual([high.catalogId]);
  expect(response).toMatchObject({ hasMore: true, total: 2 });
  expect(low.catalogId).not.toBe(high.catalogId);
});

test('an empty first page imports the results of the default provider one time', async () => {
  let imported = '';
  providerSearch.mockImplementation(async (input) => {
    const item = await store({ en: 'Zumbowing' });
    imported = item.catalogId;

    return {
      schemaVersion: 1,
      locale: input.locale,
      page: 1,
      results: [item],
      hasMore: true,
      total: 40,
    };
  });
  const search = localSearch([tmdbAdapter()]);

  const first = await search.search(request('zumbowing'));
  expect(resultIds(first)).toEqual([imported]);
  // The next page would be a local search, so the response does not promise provider pages.
  expect(first).toMatchObject({ hasMore: false, limitation: 'lookahead-exhausted' });
  expect(first.total).toBeUndefined();
  expect(providerSearch).toHaveBeenCalledWith(
    expect.objectContaining({ provider: CatalogProvider.Tmdb, query: 'zumbowing' }),
  );

  const second = await search.search(request('zumbowing'));
  expect(resultIds(second)).toEqual([imported]);
  expect(second.total).toBe(1);
  expect(providerSearch).toHaveBeenCalledTimes(1);
});

test('the search cache answers a repeated fallback without results', async () => {
  providerSearch.mockResolvedValue({
    schemaVersion: 1,
    locale: Locale.Ru,
    page: 1,
    results: [],
    hasMore: false,
  });
  const search = localSearch([tmdbAdapter()]);

  await search.search(request('zumbowing'));
  expect((await search.search(request('zumbowing'))).results).toEqual([]);
  expect(providerSearch).toHaveBeenCalledTimes(1);
});

test('a later empty page and a filter without provider support do not call the provider', async () => {
  const search = localSearch([tmdbAdapter()]);

  for (const fields of [{ page: 2 }, { filters: { yearFrom: 2000 } }]) {
    const response = await search.search(request('zumbowing', fields));
    expect(response).toMatchObject({ results: [], total: 0, hasMore: false });
    expect(response).not.toHaveProperty('limitation');
  }

  expect(providerSearch).not.toHaveBeenCalled();
});

test('a disabled provider gives the empty result, and a failing one also marks it', async () => {
  const empty = { results: [], total: 0, hasMore: false };
  const disabled = await localSearch().search(request('zumbowing'));
  expect(disabled).toMatchObject(empty);
  expect(disabled).not.toHaveProperty('limitation');

  providerSearch.mockRejectedValue(
    new ApiException(504, ApiErrorCode.TransportError, 'Provider request timed out', true),
  );
  expect(await localSearch([tmdbAdapter()]).search(request('zumbowing'))).toMatchObject({
    ...empty,
    limitation: 'upstream-unavailable',
  });
});

test('an explicit provider is searched directly, also when the local catalog has a match', async () => {
  const item = await store({ en: 'Zumbowing' });
  const search = localSearch([tmdbAdapter()]);
  providerSearch.mockRejectedValue(
    new ApiException(503, ApiErrorCode.ProviderUnavailable, 'Unavailable', true),
  );

  await expect(
    search.search(request('zumbowing', { provider: CatalogProvider.Tmdb })),
  ).rejects.toMatchObject({ code: ApiErrorCode.ProviderUnavailable });
  expect(
    resultIds(await search.search(request('zumbowing', { provider: LOCAL_CATALOG_PROVIDER }))),
  ).toEqual([item.catalogId]);
});

test('the capabilities offer the local search without an enabled provider', () => {
  const { defaults, providers } = localSearch().capabilities();

  for (const category of Object.values(Category))
    expect(providers.find((entry) => entry.provider === defaults[category])?.categories).toContain(
      category,
    );

  expect(providers.map((entry) => entry.filters)).toEqual([['yearFrom', 'yearTo', 'format']]);
});

test('a search finds no title that has the anime mark', async () => {
  const shown = await store({ en: 'Vornaklid one' });
  const marked = await store({ en: 'Vornaklid two' });
  await database.catalogItem.update({
    where: { id: marked.catalogId },
    data: { isAnime: true },
  });

  const { total, items } = await findLocalCatalogItems(database, {
    category: Category.Films,
    query: 'Vornaklid',
    locale: Locale.En,
    filters: {},
    offset: 0,
    limit: 20,
  });

  expect(total).toBe(1);
  expect(items.map(({ catalogId }) => catalogId)).toEqual([shown.catalogId]);
});
