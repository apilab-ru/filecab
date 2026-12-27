import {
  ApiErrorCode,
  CatalogImportJobKind,
  CatalogImportJobState,
  CatalogImportOutcome,
  Category,
  emptySnapshot,
  Format,
  Granularity,
  type CatalogImportJob,
} from '@filecab/contracts';
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CatalogGenreResolver } from '../catalog/catalog-genre-resolver';
import { CatalogIdentityService } from '../catalog/catalog-identity.service';
import film from '../catalog/fixtures/tmdb/movie-detail-empty-en-title.json';
import {
  TMDB_PROVIDER,
  type TmdbDiscoverQuery,
  type TmdbDiscoverRow,
  type TmdbTitleResult,
} from '../catalog/tmdb.models';
import { validateEnvironment, type ApiEnvironment } from '../config/environment';
import { createDatabaseClient } from '../database/client';
import { ApiException } from '../http/api-error';
import { CatalogImportRunner } from './catalog-import-runner';
import { latestImportJob } from './import-job-store';
import { CatalogImportEntryState } from './models/catalog-import-entry-state';
import type { TmdbImportApi } from './models/tmdb-import';
import { TmdbImportSource } from './tmdb-import-source';

const validated = validateEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
  TMDB_ENABLED: 'true',
  TMDB_ACCESS_TOKEN: 'fixture-token',
  CATALOG_POSTER_DIR: process.env.TMPDIR ?? '/tmp',
});

const database = createDatabaseClient(validated.databaseUrl);

const identity = new CatalogIdentityService(database, new CatalogGenreResolver(database));

const PAGE_SIZE = 2;

const CURRENT_YEAR = new Date().getUTCFullYear();

/** The fixture titles have IDs from this number. */
const FIRST_ID = 990_000_000;

/** Returns the environment with import limits and a high request rate. */
function environmentWith(movies: number, tv = 0, requestsPerSecond = 1000): ApiEnvironment {
  return {
    ...validated,
    providers: {
      ...validated.providers,
      tmdb: {
        ...validated.providers.tmdb,
        requestsPerSecond,
        importMaxMovies: movies,
        importMaxTv: tv,
      },
    },
  };
}

/** Builds discover rows of one year with the given popularity values. */
function titles(kind: string, first: number, year: number, values: number[]): TmdbDiscoverRow[] {
  return values.map((popularity, index) => ({
    id: `${kind}/${FIRST_ID + first + index}`,
    popularity,
    year,
  }));
}

/** Builds a result of a new title. */
function created(): TmdbTitleResult {
  return {
    outcome: CatalogImportOutcome.Created,
    entries: 0,
    popularity: null,
  } as unknown as TmdbTitleResult;
}

/** Answers as TMDB for a list of titles. `read` can replace the result of one detail read. */
function tmdb(
  rows: TmdbDiscoverRow[],
  read: (id: string) => TmdbTitleResult | null = () => null,
  totalPages: (query: TmdbDiscoverQuery, pages: number) => number = (_query, pages) => pages,
) {
  const pages: TmdbDiscoverQuery[] = [];
  const reads: string[] = [];
  const api: TmdbImportApi = {
    discoverPage: async (query) => {
      pages.push(query);
      const found = rows
        .filter((row) => row.id.startsWith(`${query.kind}/`) && row.year === query.year)
        .sort((first, second) => second.popularity - first.popularity);
      const start = (query.page - 1) * PAGE_SIZE;

      return {
        page: query.page,
        totalPages: totalPages(query, Math.ceil(found.length / PAGE_SIZE)),
        rows: found.slice(start, start + PAGE_SIZE),
      };
    },
    changesPage: async () => {
      throw new Error('The first scan reads no changes');
    },
    readTitle: async (id) => {
      reads.push(id);

      return read(id) ?? created();
    },
  };

  return { api, pages, reads };
}

/** Builds the source and a runner of one instance. */
function instance(environment: ApiEnvironment, api?: TmdbImportApi) {
  const source = new TmdbImportSource({ environment, database, identity, api });

  return { source, runner: new CatalogImportRunner(database, [source]) };
}

/** Starts an operator import, runs it and returns the job. */
async function runImport(runner: CatalogImportRunner): Promise<CatalogImportJob> {
  await runner.start(TMDB_PROVIDER);
  await runner.tick();

  return (await latestImportJob(database, TMDB_PROVIDER))!;
}

/** Builds a TMDB failure. */
function failure(status: number, code: ApiErrorCode): ApiException {
  return new ApiException(status, code, 'TMDB failure', true, undefined, undefined, {
    provider: TMDB_PROVIDER,
    origin: 'https://api.themoviedb.org',
    operation: 'details',
    stage: 'http',
    elapsedMs: 1,
    upstreamStatus: status,
  });
}

/** Removes the stored data of the tests. */
async function cleanUp(): Promise<void> {
  await database.catalogImportJob.deleteMany({ where: { provider: TMDB_PROVIDER } });
  await database.catalogImportEntry.deleteMany({ where: { source: TMDB_PROVIDER } });
  await database.catalogSyncState.deleteMany({ where: { key: { startsWith: 'tmdb-discover' } } });
  await database.catalogItem.deleteMany({
    where: {
      references: {
        some: { source: TMDB_PROVIDER, externalId: { startsWith: `movie/${FIRST_ID / 1e6}` } },
      },
    },
  });
  await database.providerRequestSlot.deleteMany({ where: { provider: TMDB_PROVIDER } });
}

beforeEach(cleanUp);

afterEach(() => vi.unstubAllGlobals());

afterAll(async () => {
  await cleanUp();
  await database.$disconnect();
});

test('imports the most popular titles of all years up to the limit of each kind', async () => {
  const old = titles('movie', 0, 1994, [100, 90, 80, 70, 60, 5]);
  const recent = titles('movie', 100, CURRENT_YEAR, [95, 50, 40, 30, 20, 10]);
  const series = titles('tv', 0, 2008, [99, 98, 97]);
  const { api, pages, reads } = tmdb([...old, ...recent, ...series]);
  const { runner } = instance(environmentWith(5, 2), api);

  const job = await runImport(runner);

  expect(job).toMatchObject({
    state: CatalogImportJobState.Succeeded,
    counts: { [CatalogImportOutcome.Created]: 7 },
  });
  expect(reads).toEqual([
    old[0].id,
    series[0].id,
    series[1].id,
    recent[0].id,
    old[1].id,
    old[2].id,
    old[3].id,
  ]);
  // The recent year has no title above the limit after its first page, so discover stops there.
  const pagesOf = (year: number) =>
    pages.filter((page) => page.kind === 'movie' && page.year === year).length;
  expect(pagesOf(1994)).toBe(2);
  expect(pagesOf(CURRENT_YEAR)).toBeLessThanOrEqual(2);
  expect(pagesOf(1980)).toBe(1);
  expect(pagesOf(1979)).toBe(0);

  // A second import has nothing to do.
  const requests = pages.length + reads.length;
  expect((await runImport(runner)).state).toBe(CatalogImportJobState.Succeeded);
  expect(pages.length + reads.length).toBe(requests);
});

test('reads each month of a year with more than 500 pages', async () => {
  const rows = titles('movie', 0, 2020, [9, 8, 7]);
  const { api, pages } = tmdb(rows, undefined, ({ year, month }, count) =>
    year === 2020 && month === undefined ? 501 : count,
  );

  const job = await runImport(instance(environmentWith(10), api).runner);

  expect(job.counts).toEqual({ [CatalogImportOutcome.Created]: 3 });
  const split = pages.filter((page) => page.year === 2020);
  expect(split.filter((page) => page.month === undefined)).toHaveLength(1);
  expect(new Set(split.map((page) => page.month)).size).toBe(13);
});

test('a failed or rejected title fails only itself, and the next title replaces it', async () => {
  const rows = titles('movie', 0, 2000, [60, 50, 40, 30, 20, 10]);
  const broken = new Set([rows[0].id, rows[2].id]);
  const { api, reads } = tmdb(rows, (id) => {
    if (id === rows[1].id) return { outcome: CatalogImportOutcome.SkippedAnime };

    if (!broken.has(id)) return null;

    // One title has a malformed response. For the other one, TMDB always fails.
    throw id === rows[0].id
      ? failure(502, ApiErrorCode.InvalidResponse)
      : failure(503, ApiErrorCode.ProviderUnavailable);
  });
  const { runner } = instance(environmentWith(2), api);

  expect(await runImport(runner)).toMatchObject({
    state: CatalogImportJobState.Succeeded,
    counts: {
      [CatalogImportOutcome.Failed]: 2,
      [CatalogImportOutcome.SkippedAnime]: 1,
      [CatalogImportOutcome.Created]: 2,
    },
  });
  // The reader can also request a known title to check that TMDB answers.
  const queued = new Set(rows.map((row) => row.id));
  expect([...new Set(reads)].filter((id) => queued.has(id))).toEqual(
    rows.slice(0, 5).map((row) => row.id),
  );
  expect(
    await database.catalogImportEntry.count({ where: { state: CatalogImportEntryState.Pending } }),
  ).toBe(1);
});

test('a rate limit pauses the scan, and another instance reads only the other titles', async () => {
  const rows = titles('movie', 0, 2000, [60, 50, 40, 30]);
  let limited = true;
  const { api, reads } = tmdb(rows, (id) => {
    if (limited && [rows[2].id, rows[3].id].includes(id))
      throw failure(429, ApiErrorCode.RateLimited);

    return null;
  });

  expect(await runImport(instance(environmentWith(4), api).runner)).toMatchObject({
    state: CatalogImportJobState.Queued,
    counts: { [CatalogImportOutcome.Created]: 2 },
    resumeAt: expect.any(String),
  });

  limited = false;
  reads.length = 0;
  await database.$executeRaw`UPDATE "CatalogImportJob" SET "runAfter" = now()`;
  await instance(environmentWith(4), api).runner.tick();

  expect(reads).toEqual([rows[2].id, rows[3].id]);
  expect(await latestImportJob(database, TMDB_PROVIDER)).toMatchObject({
    state: CatalogImportJobState.Succeeded,
    counts: { [CatalogImportOutcome.Created]: 4 },
  });
});

test('a new import after a stopped scan continues from the queue', async () => {
  const rows = titles('movie', 0, 2000, [60, 50, 40, 30]);
  let limited = true;
  const { api, reads } = tmdb(rows, (id) => {
    if (limited && [rows[2].id, rows[3].id].includes(id))
      throw failure(429, ApiErrorCode.RateLimited);

    return null;
  });
  const { runner } = instance(environmentWith(4), api);
  const waiting = await runImport(runner);
  await runner.stop(TMDB_PROVIDER);

  expect(await latestImportJob(database, TMDB_PROVIDER)).toMatchObject({
    jobId: waiting.jobId,
    state: CatalogImportJobState.Cancelled,
    counts: { [CatalogImportOutcome.Created]: 2 },
    pauses: 1,
  });

  limited = false;
  reads.length = 0;
  const next = await runImport(runner);

  expect(next.jobId).not.toBe(waiting.jobId);
  expect(reads).toEqual([rows[2].id, rows[3].id]);
  expect(next).toMatchObject({
    state: CatalogImportJobState.Succeeded,
    counts: { [CatalogImportOutcome.Created]: 2 },
  });
});

test('a missing record keeps its catalog item and marks it', async () => {
  const [row] = titles('movie', 0, 2000, [60]);
  const { catalogId, snapshot } = await identity.observe(Category.Films, Granularity.Film, {
    ...emptySnapshot(),
    titles: { en: 'Kept' },
    references: [{ source: TMDB_PROVIDER, id: row.id }],
  });
  const { api } = tmdb([row], () => ({ outcome: CatalogImportOutcome.UpstreamMissing }));

  expect((await runImport(instance(environmentWith(1), api).runner)).counts).toEqual({
    [CatalogImportOutcome.UpstreamMissing]: 1,
  });
  // The discover row also gave the popularity.
  expect(await database.catalogItem.findUnique({ where: { id: catalogId } })).toMatchObject({
    snapshot,
    popularity: 60,
    upstreamMissing: true,
  });
});

test('the schedule does not start the first scan', async () => {
  const { api } = tmdb([]);
  const { source, runner } = instance(environmentWith(1), api);

  expect(await source.scheduledKind()).toBeNull();
  expect((await runImport(runner)).state).toBe(CatalogImportJobState.Succeeded);
  expect(await source.scheduledKind()).toBe(CatalogImportJobKind.DailyUpdate);
});

test('a write conflict of a title does not fail the title', async () => {
  const rows = titles('movie', 0, 2000, [60, 50]);
  let conflicts = 1;
  const { api } = tmdb(rows, () => {
    if (conflicts-- > 0) throw new Error('TransactionWriteConflict');

    return null;
  });

  expect(await runImport(instance(environmentWith(2), api).runner)).toMatchObject({
    state: CatalogImportJobState.Succeeded,
    counts: { [CatalogImportOutcome.Created]: 2 },
  });
});

test.each([
  ['malformed', failure(502, ApiErrorCode.InvalidResponse)],
  ['unavailable', failure(503, ApiErrorCode.ProviderUnavailable)],
])('a %s answer for every title keeps a small batch in the queue', async (_name, error) => {
  const rows = titles('movie', 0, 2000, [60, 50, 40, 30, 20, 10]);
  const { api } = tmdb(rows, () => {
    throw error;
  });

  const job = await runImport(instance(environmentWith(3), api).runner);

  expect(job).toMatchObject({ state: CatalogImportJobState.Queued, counts: {} });
  expect(
    await database.catalogImportEntry.count({ where: { state: CatalogImportEntryState.Failed } }),
  ).toBe(0);
});

test('a request from before an outage does not fail the titles of the outage', async () => {
  const rows = titles('movie', 0, 2000, [60, 50, 40]);
  let down = true;
  let refused = 0;
  let firstReads = 0;
  const { api } = tmdb(rows);
  const { runner } = instance(environmentWith(3), {
    ...api,
    readTitle: async (id) => {
      if (!down) return api.readTitle(id);

      if (id === rows[0].id && firstReads++ === 0) {
        // This request started before the outage and ends well after the other two failed.
        await vi.waitFor(() => expect(refused).toBe(2));

        return created();
      }

      refused += 1;
      throw failure(503, ApiErrorCode.ProviderUnavailable);
    },
  });

  expect(await runImport(runner)).toMatchObject({
    state: CatalogImportJobState.Queued,
    counts: { [CatalogImportOutcome.Created]: 1 },
  });

  down = false;
  expect(await runImport(runner)).toMatchObject({
    state: CatalogImportJobState.Succeeded,
    counts: { [CatalogImportOutcome.Created]: 3 },
  });
});

test('many titles are read at the same time, but only 3 of them write', async () => {
  const rows = titles('movie', 0, 2000, [60, 50, 40, 30, 20, 10, 9, 8]);
  const { api } = tmdb(rows);
  let reading = 0;
  let writing = 0;
  let mostReads = 0;
  let mostWrites = 0;
  const { runner } = instance(environmentWith(rows.length), {
    ...api,
    readTitle: async (_id, writeLimit) => {
      reading += 1;
      mostReads = Math.max(mostReads, reading);
      // The titles answer together, so all of them want to write at once.
      await vi.waitFor(() => expect(mostReads).toBe(rows.length));
      reading -= 1;

      return writeLimit!(async () => {
        writing += 1;
        mostWrites = Math.max(mostWrites, writing);
        await new Promise((resolve) => setTimeout(resolve, 10));
        writing -= 1;

        return created();
      });
    },
  });

  expect((await runImport(runner)).counts).toEqual({
    [CatalogImportOutcome.Created]: rows.length,
  });
  expect(mostWrites).toBe(3);
});

test('stores parallel details through the TMDB adapter and joins a Kinopoisk item', async () => {
  const rows = titles(
    'movie',
    0,
    CURRENT_YEAR,
    Array.from({ length: 60 }, (_, index) => 100 - index),
  );
  await identity.observe(Category.Films, Granularity.Film, {
    ...emptySnapshot(),
    titles: { ru: 'Кинопоиск' },
    format: Format.Movie,
    references: [
      { source: 'kinopoisk', id: `import-fixture-${FIRST_ID}` },
      { source: TMDB_PROVIDER, id: rows[0].id },
    ],
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL) => {
      const [, , route, id] = input.pathname.split('/');

      if (route !== 'discover')
        return Response.json({ ...film, id: Number(id), external_ids: { imdb_id: `tt${id}` } });

      const page = Number(input.searchParams.get('page'));
      const current = input.searchParams.get('primary_release_year') === String(CURRENT_YEAR);
      const found = current ? rows.slice((page - 1) * 20, page * 20) : [];

      return Response.json({
        page,
        total_pages: current ? 3 : 1,
        results: found.map((row) => ({
          id: Number(row.id.split('/')[1]),
          popularity: row.popularity,
          release_date: `${CURRENT_YEAR}-01-01`,
        })),
      });
    }),
  );

  // 40 requests a second is the highest permitted rate.
  const job = await runImport(instance(environmentWith(60, 0, 40)).runner);

  expect(job).toMatchObject({
    state: CatalogImportJobState.Succeeded,
    counts: { [CatalogImportOutcome.Created]: 59, [CatalogImportOutcome.MatchedKinopoisk]: 1 },
  });
});
