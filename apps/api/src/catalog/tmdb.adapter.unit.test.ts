import {
  ApiErrorCode,
  CatalogImportOutcome,
  Category,
  Format,
  Locale,
  type CatalogRecord,
} from '@filecab/contracts';
import { describe, expect, test, vi } from 'vitest';
import type { CatalogIdentityService } from './catalog-identity.service';
import discoverPage from './fixtures/tmdb/discover-movie-page.json';
import changesPage from './fixtures/tmdb/movie-changes-page.json';
import animeFilm from './fixtures/tmdb/movie-detail-anime.json';
import film from './fixtures/tmdb/movie-detail-empty-en-title.json';
import notFound from './fixtures/tmdb/not-found-movie.json';
import series from './fixtures/tmdb/tv-detail-series.json';
import { TmdbAdapter } from './tmdb.adapter';
import { TmdbClient, isTmdbRecordMissing } from './tmdb.client';
import { TmdbKind } from './tmdb.models';

const TOKEN = 'private-token';

const CATALOG_ID = 'catalog-fixture';

/** Builds a JSON response of TMDB. */
function json(value: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(value), init);
}

/** Builds an adapter that answers the requests in order and keeps the observed records. */
function setup(...responses: (Response | Error)[]) {
  const urls: URL[] = [];
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    urls.push(input as URL);
    const response = responses.shift();

    if (!response || response instanceof Error) throw response ?? new Error('No response');

    return response;
  });
  const observe = vi.fn<CatalogIdentityService['observe']>(
    async (category, granularity, snapshot, _names, options) => ({
      schemaVersion: 1,
      catalogId: CATALOG_ID,
      category,
      granularity,
      snapshot:
        options?.merge?.(null, snapshot, CATALOG_ID, {
          fetchedAt: null,
          foreignReferences: [],
        }) ?? snapshot,
    }),
  );
  const fetchedIds = vi.fn<CatalogIdentityService['fetchedIds']>(async () => new Map());
  const animeIds = vi.fn<CatalogIdentityService['animeIds']>(async () => new Set());
  const publishEntries = vi.fn(async (_catalogId: string) => 2);
  const coolDown = vi.fn(async (_seconds: number | undefined) => undefined);
  const client = new TmdbClient(
    { origin: 'https://api.themoviedb.org', accessToken: TOKEN, timeoutMs: 1000, retries: 1 },
    { acquire: async () => undefined, coolDown },
    fetcher,
  );
  const adapter = new TmdbAdapter(
    client,
    { observe, fetchedIds, animeIds } as unknown as CatalogIdentityService,
    {
      imageOrigin: 'https://image.tmdb.org',
      concurrency: 2,
      publishEntries,
    },
  );

  return { adapter, observe, fetchedIds, animeIds, publishEntries, coolDown, fetcher, urls };
}

/** Reads the stored snapshot of a film fixture with changed fields. */
async function filmSnapshot(fields: Record<string, unknown>) {
  return (await setup(json({ ...film, ...fields })).adapter.details(`movie/${film.id}`)).snapshot;
}

/** Builds the translations of a detail response. */
function translations(...entries: [language: string, region: string, data: object][]) {
  return {
    translations: entries.map(([iso_639_1, iso_3166_1, data]) => ({ iso_639_1, iso_3166_1, data })),
  };
}

describe('TMDB records', () => {
  test('normalizes a film whose English title is empty in the translations', async () => {
    const { adapter, observe } = setup(json(film));
    const record = await adapter.details('movie/1003596');

    expect(record).toMatchObject({
      category: Category.Films,
      granularity: 'film',
      snapshot: {
        titles: { en: 'Avengers: Doomsday', ru: 'Мстители: Доктор Дум' },
        descriptions: { en: film.overview },
        posterUrl: 'https://image.tmdb.org/t/p/w342/jzPwsojjFStf5lR5Nm07w2hH56G.jpg',
        posterUrlRu: `/posters/${CATALOG_ID}.jpg`,
        year: 2026,
        format: Format.Movie,
        episodeCount: null,
        genres: ['provider:tmdb:878', 'provider:tmdb:28', 'provider:tmdb:12'],
        providerRatings: [
          {
            value: 6.6,
            scale: 10,
            provenance: { source: 'https://www.themoviedb.org/movie/1003596' },
          },
        ],
        references: [
          { source: 'tmdb', id: 'movie/1003596' },
          { source: 'imdb', id: 'tt21357150' },
        ],
      },
    });
    // The Russian overview is empty. It never gets the English text.
    expect(record.snapshot.descriptions).not.toHaveProperty('ru');
    expect(observe.mock.calls[0]?.[4]).toMatchObject({
      popularity: 1570.7845,
      fetchedAt: expect.any(Date),
    });
  });

  test('normalizes a series with its declared episodes', async () => {
    const record = await setup(json(series)).adapter.details('tv/1399');

    expect(record).toMatchObject({
      category: Category.Tv,
      granularity: 'series',
      snapshot: {
        titles: { en: 'Game of Thrones', ru: 'Игра Престолов' },
        year: 2011,
        format: Format.TvSeries,
        episodeCount: 73,
        references: [
          { source: 'tmdb', id: 'tv/1399' },
          { source: 'imdb', id: 'tt0944947' },
        ],
      },
    });
  });

  test('prefers the US translation and keeps the original title under its language', async () => {
    const snapshot = await filmSnapshot({
      title: 'Base title',
      original_title: 'Titre original',
      original_language: 'fr',
      translations: translations(
        ['en', 'GB', { title: 'British title' }],
        ['en', 'US', { title: ' American title ', overview: 'American text' }],
        ['ru', 'RU', { title: 'Название', overview: 'Описание' }],
      ),
    });

    expect(snapshot.titles).toEqual({ en: 'American title', ru: 'Название', fr: 'Titre original' });
    expect(snapshot.descriptions).toEqual({ en: 'American text', ru: 'Описание' });
  });

  test('uses the detail texts without translations and invents no Russian text', async () => {
    const snapshot = await filmSnapshot({ translations: translations() });

    expect(snapshot.titles).toEqual({ en: 'Avengers: Doomsday' });
    expect(snapshot.descriptions).toEqual({ en: film.overview });
  });

  test('gives the other names of films and series, main regions first and without long names', async () => {
    const name = (iso_3166_1: string, title: string) => ({ iso_3166_1, title, type: '' });
    const { adapter, observe, urls } = setup(
      json({
        ...film,
        alternative_titles: {
          titles: [
            ...Array.from({ length: 60 }, (_, index) => name('BR', `Nome ${index}`)),
            name('RU', ' Мстители 5 '),
            name('US', film.title),
            name('US', 'x'.repeat(201)),
          ],
        },
      }),
      json({ ...series, alternative_titles: { results: [name('US', 'GoT')] } }),
      json(film),
    );
    await adapter.details('movie/1003596');
    await adapter.details('tv/1399');
    await adapter.details('movie/1003596');
    const [filmNames, seriesNames, noNames] = observe.mock.calls.map((call) => call[3]);

    expect(filmNames).toHaveLength(50);
    expect(filmNames?.slice(0, 2)).toEqual(['Мстители 5', 'Nome 0']);
    expect(seriesNames).toEqual(['GoT']);
    expect(noNames).toEqual([]);
    expect(urls[0]!.searchParams.get('append_to_response')).toContain('alternative_titles');
  });

  test('uses the original title of a Russian record when its Russian title is empty', async () => {
    const original = { original_title: 'Брат', original_language: 'ru', title: 'Brother' };
    const empty = await filmSnapshot({
      ...original,
      translations: translations(['ru', 'RU', { title: '' }]),
    });
    const translated = await filmSnapshot({
      ...original,
      translations: translations(['ru', 'RU', { title: 'Брат 1' }]),
    });

    expect(empty.titles).toEqual({ en: 'Brother', ru: 'Брат' });
    expect(translated.titles.ru).toBe('Брат 1');
  });

  test.each([null, '', '/../secret.jpg', '/poster.svg', 'https://example.com/a.jpg'])(
    'gives no poster links for the poster path %j',
    async (poster_path) => {
      expect(await filmSnapshot({ poster_path })).toMatchObject({
        posterUrl: null,
        posterUrlRu: null,
      });
    },
  );

  test('keeps unknown values empty', async () => {
    expect(
      await filmSnapshot({ release_date: '', vote_count: 0, external_ids: { imdb_id: '' } }),
    ).toMatchObject({
      year: null,
      providerRatings: [],
      references: [{ source: 'tmdb', id: 'movie/1003596' }],
    });
  });

  test('skips anime by its genre and language, and by its keyword', async () => {
    const byGenre = setup(json(animeFilm), json(animeFilm));

    expect(await byGenre.adapter.readTitle('movie/129')).toEqual({
      outcome: CatalogImportOutcome.SkippedAnime,
    });
    await expect(byGenre.adapter.details('movie/129')).rejects.toMatchObject({
      reason: 'skipped-anime',
    });

    const byKeyword = setup(json({ ...series, keywords: { results: [{ id: 210024 }] } }));

    expect(await byKeyword.adapter.readTitle('tv/1399')).toEqual({
      outcome: CatalogImportOutcome.SkippedAnime,
    });
    expect(byGenre.observe).not.toHaveBeenCalled();
    expect(byKeyword.observe).not.toHaveBeenCalled();
  });

  test('rejects an adult record', async () => {
    const { adapter, observe } = setup(json({ ...film, adult: true }));

    await expect(adapter.readTitle('movie/1003596')).rejects.toMatchObject({
      reason: 'skipped-adult',
    });
    expect(observe).not.toHaveBeenCalled();
  });
});

describe('TMDB failures', () => {
  test.each([
    ['another record', { ...film, id: 7 }, 'id'],
    ['no keywords', { ...film, keywords: undefined }, 'keywords'],
    ['a list of translations', { ...film, translations: [] }, 'translations'],
    ['a list of keywords', { ...film, keywords: [] }, 'keywords'],
    ['an invalid genre', { ...film, genres: [{ id: 'x' }] }, 'genres.0.id'],
  ])('rejects a response with %s before it is stored', async (_name, body, field) => {
    const { adapter, observe } = setup(json(body));

    await expect(adapter.readTitle('movie/1003596')).rejects.toMatchObject({
      code: ApiErrorCode.InvalidResponse,
      providerDiagnostic: { stage: 'schema', validationFields: [field] },
    });
    expect(observe).not.toHaveBeenCalled();
  });

  test('separates a missing record from a foreign 404', async () => {
    const { adapter } = setup(
      json(notFound, { status: 404 }),
      json(notFound, { status: 404 }),
      new Response('<html>', { status: 404 }),
    );

    expect(await adapter.readTitle('movie/1')).toEqual({
      outcome: CatalogImportOutcome.UpstreamMissing,
    });
    expect(isTmdbRecordMissing(await adapter.details('movie/1').catch((error) => error))).toBe(
      true,
    );
    await expect(adapter.readTitle('movie/1')).rejects.toMatchObject({
      code: ApiErrorCode.InvalidResponse,
    });
  });

  test('reports a rate limit with its delay and sends no second request', async () => {
    const { adapter, coolDown, fetcher } = setup(
      new Response('', { status: 429, headers: { 'retry-after': '17' } }),
    );

    await expect(adapter.readTitle('movie/1')).rejects.toMatchObject({
      code: ApiErrorCode.RateLimited,
      retryAfterSeconds: 17,
    });
    expect(coolDown).toHaveBeenCalledWith(17);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test('repeats a request after a server error', async () => {
    const { adapter } = setup(new Response('', { status: 502 }), json(film));

    expect(await adapter.readTitle('movie/1003596')).toMatchObject({
      outcome: CatalogImportOutcome.Created,
    });
  });

  test('keeps the token out of URLs and errors', async () => {
    const failure = new TypeError('fetch failed', { cause: { authorization: TOKEN } });
    const { adapter, fetcher, urls } = setup(new Response('', { status: 401 }), failure, failure);
    const errors = [
      await adapter.details('movie/1').catch((error) => error),
      await adapter.details('movie/1').catch((error) => error),
    ];

    expect(errors[0]).toMatchObject({
      code: ApiErrorCode.ProviderUnavailable,
      safeMessage: 'TMDB credentials were rejected',
    });

    for (const error of errors) {
      expect(JSON.stringify({ ...error, stack: error.stack })).not.toContain(TOKEN);
      expect(error.cause).toBeUndefined();
    }

    expect(urls.join()).not.toContain(TOKEN);
    expect(fetcher.mock.calls[0]?.[1]?.headers).toMatchObject({ authorization: `Bearer ${TOKEN}` });
  });
});

describe('TMDB lookup by IMDb ID', () => {
  test('stores the only record of the ID', async () => {
    const { adapter, urls } = setup(
      json({ movie_results: [], tv_results: [{ id: 1399 }] }),
      json(series),
    );
    const record = await adapter.resolveReference('imdb', 'tt0944947');

    expect(record.snapshot.references[0]?.id).toBe('tv/1399');
    expect(urls[0]!.href).toBe(
      'https://api.themoviedb.org/3/find/tt0944947?external_source=imdb_id',
    );
  });

  test('is a conflict when another catalog item owns the ID', async () => {
    const { adapter, observe, publishEntries } = setup(
      json({ movie_results: [], tv_results: [{ id: 1399 }] }),
      json(series),
    );
    observe.mockImplementationOnce(async (category, granularity, snapshot, _names, options) => ({
      schemaVersion: 1,
      catalogId: CATALOG_ID,
      category,
      granularity,
      snapshot: options!.merge!(snapshot, snapshot, CATALOG_ID, {
        fetchedAt: new Date(),
        foreignReferences: [{ source: 'imdb', id: 'tt0944947' }],
      }),
    }));

    await expect(adapter.resolveReference('imdb', 'tt0944947')).rejects.toMatchObject({
      code: ApiErrorCode.Conflict,
    });
    // The TMDB item is still refreshed.
    expect(publishEntries).toHaveBeenCalledWith(CATALOG_ID);
  });

  test.each([
    ['no record', [], ApiErrorCode.NotFound],
    ['several records', [{ id: 1 }, { id: 2 }], ApiErrorCode.Conflict],
    ['a record of another ID', [{ id: 1003596 }], ApiErrorCode.InvalidResponse],
  ])('rejects %s', async (_name, movie_results, code) => {
    const { adapter, observe } = setup(json({ movie_results, tv_results: [] }), json(film));

    await expect(adapter.resolveReference('imdb', 'tt0944947')).rejects.toMatchObject({ code });
    expect(observe).not.toHaveBeenCalled();
  });

  test.each(['tt1', 'nm0944947', 'tt0944947/../../account', 'tt0944947?x=1'])(
    'sends no request for the invalid ID %s',
    async (id) => {
      const { adapter, fetcher } = setup();

      await expect(adapter.resolveReference('imdb', id)).rejects.toMatchObject({
        code: ApiErrorCode.ValidationError,
      });
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
});

describe('TMDB job operations', () => {
  test('reads a discover page of a year', async () => {
    const { adapter, urls } = setup(json(discoverPage));
    const page = await adapter.discoverPage({ kind: TmdbKind.Movie, year: 2026, page: 1 });

    expect(page).toMatchObject({
      totalPages: 1001,
      rows: [{ id: 'movie/1003596', popularity: 1570.7845, year: 2026 }, {}, {}, {}, {}],
    });
    expect(Object.fromEntries(urls[0]!.searchParams)).toEqual({
      primary_release_year: '2026',
      sort_by: 'popularity.desc',
      include_adult: 'false',
      without_keywords: '210024',
      page: '1',
    });
  });

  test('limits a discover page to one month', async () => {
    const { adapter, urls } = setup(json({ page: 3, total_pages: 9, results: [] }));

    await adapter.discoverPage({ kind: TmdbKind.Tv, year: 2024, month: 2, page: 3 });

    expect(urls[0]!.pathname).toBe('/3/discover/tv');
    expect(Object.fromEntries(urls[0]!.searchParams)).toMatchObject({
      'first_air_date.gte': '2024-02-01',
      'first_air_date.lte': '2024-02-29',
    });
    expect(urls[0]!.searchParams.has('first_air_date_year')).toBe(false);
  });

  test('reads a changes page', async () => {
    const { adapter, urls } = setup(json(changesPage));
    const page = await adapter.changesPage({
      kind: TmdbKind.Movie,
      startDate: '2026-12-10',
      endDate: '2026-12-23',
      page: 1,
    });

    expect(page.totalPages).toBe(136);
    expect(page.ids[0]).toBe('movie/1238520');
    expect(urls[0]!.href).toBe(
      'https://api.themoviedb.org/3/movie/changes?start_date=2026-12-10&end_date=2026-12-23&page=1',
    );
  });
});

describe('TMDB text search', () => {
  const request = {
    provider: 'tmdb',
    category: Category.Films,
    locale: Locale.En,
    query: 'Fixture',
    page: 1,
    pageSize: 3,
  };

  test('stores the details of the results without anime and broken records', async () => {
    const rows = [
      { id: 129, genre_ids: [16], original_language: 'ja' },
      { id: 1 },
      { id: 2 },
      { id: 1003596 },
    ];
    const { adapter, urls } = setup(
      json({ page: 1, total_pages: 1, results: rows }),
      json(notFound, { status: 404 }),
      json({ ...film, id: 2, keywords: { keywords: [{ id: 210024 }] } }),
      json(film),
    );
    const response = await adapter.search(request);

    expect(response.results.map(({ snapshot }) => snapshot.references[0]?.id)).toEqual([
      'movie/1003596',
    ]);
    expect(response.hasMore).toBe(false);
    expect(urls.map(({ pathname }) => pathname)).not.toContain('/3/movie/129');
  });

  /** Answers a search with the rows and each detail with the film, or with anime. */
  function searchable(ids: number[], anime: number[] = [], totalPages = 1) {
    const context = setup();
    const store = context.observe.getMockImplementation()!;
    // Each TMDB record has its own catalog item.
    context.observe.mockImplementation(async (...input) => {
      const record = await store(...input);

      return { ...record, catalogId: `catalog-${record.snapshot.references[0]!.id}` };
    });
    context.fetcher.mockImplementation(async (input) => {
      const url = input as URL;
      context.urls.push(url);

      if (url.pathname === '/3/search/movie')
        return json({
          page: Number(url.searchParams.get('page')),
          total_pages: totalPages,
          results: ids.map((id) => ({ id })),
        });

      const id = Number(url.pathname.split('/').at(-1));
      const keywords = anime.includes(id) ? [{ id: 210024 }] : [];

      return json({ ...film, id, keywords: { keywords } });
    });

    return context;
  }

  /** Lists the TMDB numbers of a response. */
  const numbers = (records: CatalogRecord[]) =>
    records.map(({ snapshot }) => Number(snapshot.references[0]!.id.split('/')[1]));

  test('fills the pages with accepted records only', async () => {
    const ids = [1, 2, 3, 4, 5, 6, 7];
    const first = await searchable(ids, [1, 2, 5]).adapter.search({ ...request, pageSize: 2 });
    const second = await searchable(ids, [1, 2, 5]).adapter.search({
      ...request,
      page: 2,
      pageSize: 2,
    });

    expect(numbers(first.results)).toEqual([3, 4]);
    expect(first.hasMore).toBe(true);
    expect(numbers(second.results)).toEqual([6, 7]);
    expect(second).toMatchObject({ hasMore: false });
    expect(second.limitation).toBeUndefined();
  });

  test('has no more results when only rejected records follow', async () => {
    const response = await searchable([1, 2, 3], [2, 3]).adapter.search({
      ...request,
      pageSize: 1,
    });

    expect(numbers(response.results)).toEqual([1]);
    expect(response.hasMore).toBe(false);
  });

  test('leaves out the titles that have the anime mark', async () => {
    const { adapter, animeIds } = searchable([1, 2, 3]);
    animeIds.mockResolvedValue(new Set(['movie/2']));
    const response = await adapter.search(request);

    expect(numbers(response.results)).toEqual([1, 3]);
  });

  test('reads no details of stored records outside the page', async () => {
    const { adapter, fetchedIds, urls } = searchable([1, 2, 3, 4]);
    fetchedIds.mockResolvedValue(
      new Map([1, 2, 3, 4].map((id) => [`movie/${id}`, `catalog-${id}`])),
    );
    const response = await adapter.search({ ...request, page: 2, pageSize: 1 });

    expect(numbers(response.results)).toEqual([2]);
    expect(response.hasMore).toBe(true);
    expect(urls.map(({ pathname }) => pathname)).toEqual(['/3/search/movie', '/3/movie/2']);
  });

  test('counts two TMDB records of one catalog item as one result', async () => {
    const pageOf = async (page: number) => {
      const { adapter, fetchedIds, observe } = searchable([1, 2, 3]);
      const itemOf = (id: string) => (id === 'movie/3' ? 'catalog-b' : 'catalog-a');
      const store = observe.getMockImplementation()!;
      fetchedIds.mockImplementation(
        async (_source, ids) => new Map(ids.map((id) => [id, itemOf(id)])),
      );
      observe.mockImplementation(async (...input) => {
        const record = await store(...input);

        return { ...record, catalogId: itemOf(record.snapshot.references[0]!.id) };
      });

      return adapter.search({ ...request, page, pageSize: 1 });
    };
    const [first, second] = [await pageOf(1), await pageOf(2)];

    expect(first.results.map(({ catalogId }) => catalogId)).toEqual(['catalog-a']);
    expect(first.hasMore).toBe(true);
    expect(second.results.map(({ catalogId }) => catalogId)).toEqual(['catalog-b']);
    expect(second.hasMore).toBe(false);
  });

  test('reports the limitation when it reaches the bound of the detail reads', async () => {
    const ids = Array.from({ length: 100 }, (_, index) => index + 1);
    const { adapter, urls } = searchable(ids, ids);
    const response = await adapter.search(request);

    expect(response).toMatchObject({
      results: [],
      hasMore: false,
      limitation: 'lookahead-exhausted',
    });
    expect(urls.length).toBeLessThan(50);
  });

  test('fails when TMDB stops answering during the details', async () => {
    const { adapter } = setup(
      json({ page: 1, total_pages: 1, results: [{ id: 1 }] }),
      new Response('', { status: 429 }),
    );

    await expect(adapter.search(request)).rejects.toMatchObject({ code: ApiErrorCode.RateLimited });
  });
});

describe('TMDB refresh of stored items', () => {
  /** Reads the film again over the snapshot of the first read. */
  async function readAgain(fields: object = {}) {
    const context = setup(json(film), json({ ...film, ...fields }));
    const stored = (await context.adapter.details('movie/1003596')).snapshot;
    context.observe.mockImplementationOnce(
      async (category, granularity, snapshot, _names, options) => ({
        schemaVersion: 1,
        catalogId: CATALOG_ID,
        category,
        granularity,
        snapshot: options!.merge!(stored, snapshot, CATALOG_ID, {
          fetchedAt: new Date(),
          foreignReferences: [],
        }),
      }),
    );

    return { ...context, stored };
  }

  test('publishes the linked entries of a stored item, not of a new one', async () => {
    const { adapter, publishEntries } = await readAgain();

    expect(publishEntries).not.toHaveBeenCalled();
    expect(await adapter.readTitle('movie/1003596')).toMatchObject({ entries: 2 });
    expect(publishEntries).toHaveBeenCalledWith(CATALOG_ID);
  });

  test('keeps an equal snapshot when TMDB changed nothing', async () => {
    vi.useFakeTimers();

    try {
      const { adapter, stored } = await readAgain();
      vi.advanceTimersByTime(60_000);

      expect((await adapter.details('movie/1003596')).snapshot).toEqual(stored);
    } finally {
      vi.useRealTimers();
    }
  });

  test('keeps the read when publishing fails', async () => {
    const { adapter, publishEntries } = await readAgain();
    publishEntries.mockRejectedValueOnce(new Error('Database failure'));

    expect(await adapter.readTitle('movie/1003596')).toMatchObject({
      outcome: CatalogImportOutcome.Refreshed,
      entries: 0,
    });
  });
});
