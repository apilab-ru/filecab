import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'vitest';
import {
  Category,
  emptySnapshot,
  Granularity,
  QuickMarkingJobKind,
  QuickMarkingJobState,
} from '@filecab/contracts';
import { KinopoiskDayBudget } from '../catalog/kinopoisk-day-budget';
import { MAX_PROVIDER_PAUSES } from '../catalog/provider-pause';
import { validateEnvironment } from '../config/environment';
import { createDatabaseClient } from '../database/client';
import type { PrismaClient } from '../generated/prisma/client';
import type { QuickMarkingJobDispatcher } from '../mark-queue/quick-marking-job-dispatcher';
import { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import {
  QuickMarkingSchedulePeriod,
  QuickMarkingScheduler,
} from '../mark-queue/quick-marking-scheduler';
import { startPause } from './poster-pause';
import { QuickMarkingKinopoiskVoteRunner } from './quick-marking-kinopoisk-runner';

const HOST = 'https://avatars.mds.yandex.net/get-kinopoisk-image';

const JOB = QuickMarkingJobKind.KinopoiskVotes;

/** The fake `votes` values that are not 10 times the TMDB ID. */
const VOTES_BY_TMDB: Record<number, object> = { 902: {}, 909: { kp: 0 } };

let database: PrismaClient;
let store: QuickMarkingJobStore;
let catalogIds: string[];
let buildId: string;

/** The TMDB IDs of each lookup. */
let lookups: string[][];

/** The token status of the fake provider. */
let remaining: number;

/** Runs after each lookup of the fake provider. */
let afterLookup: () => Promise<void>;

/** Runs before the fake provider answers a token read. */
let beforeToken: () => Promise<void>;

/**
 * Replaces Kinopoisk. Each requested title has votes of 10 times its ID, except 902 without votes
 * and 909 with 0 votes. 906 has no result.
 */
const fakeFetch: typeof fetch = async (input) => {
  const url = new URL(String(input));

  if (url.pathname === '/v1.5/token') {
    await beforeToken();

    return Response.json({
      requestsLimit: 200,
      requestsRemaining: remaining,
      resetAt: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(),
    });
  }

  // A vote read also takes records without a poster.
  if (url.searchParams.has('notNullFields')) return new Response(null, { status: 400 });

  const ids = url.searchParams.getAll('externalId.tmdb');
  lookups.push(ids);
  await afterLookup();

  // A batch with 911 has two pages: the second one has the record of 912.
  const paged = ids.includes('911');
  const secondPage = url.searchParams.get('next') === 'cursor-2';

  return Response.json({
    hasNext: paged && !secondPage,
    next: paged && !secondPage ? 'cursor-2' : null,
    docs: ids
      .map(Number)
      .filter((tmdb) => tmdb !== 906 && (!paged || secondPage === (tmdb === 912)))
      .map((tmdb) => ({
        type: url.searchParams.getAll('type').includes('movie') ? 'movie' : 'tv-series',
        externalId: { tmdb },
        poster: { url: `${HOST}/${tmdb}/orig` },
        votes: VOTES_BY_TMDB[tmdb] ?? { kp: tmdb * 10 },
      })),
  });
};

/** Stores a film, or a TV series, with a Kinopoisk poster. `ageDays` gives an earlier vote read. */
async function film(
  tmdb: number,
  tmdbVotes: number,
  ageDays?: number,
  poster = `${HOST}/${tmdb}/orig`,
  category = Category.Films,
): Promise<string> {
  const id = randomUUID();
  catalogIds.push(id);
  await database.catalogItem.create({
    data: {
      id,
      category,
      granularity: category === Category.Films ? Granularity.Film : Granularity.Series,
      tmdbVotes,
      kinopoiskVotes: 5,
      kinopoiskVotesAt:
        ageDays === undefined ? null : new Date(Date.now() - ageDays * 24 * 60 * 60 * 1000),
      snapshot: { ...emptySnapshot(), posterUrlRu: poster } as object,
      references: {
        create: {
          source: 'tmdb',
          externalId: `${category === Category.Films ? 'movie' : 'tv'}/${tmdb}`,
        },
      },
    },
  });

  return id;
}

/** Puts a title into the current quick marking queue. */
async function queue(catalogId: string, rank: number): Promise<void> {
  await database.markQueueItem.create({
    data: {
      buildId,
      category: Category.Films,
      rank,
      subjectKind: 'title',
      subjectId: catalogId,
      catalogId,
      viewers: 1,
    },
  });
}

/** Starts a job and runs it one time, as the dispatcher does. */
async function runPass(): Promise<void> {
  await store.create(JOB);
  const claimed = await store.claim(JOB);
  const environment = validateEnvironment({
    ...process.env,
    NODE_ENV: 'test',
    WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
    EXTENSION_ORIGINS: `chrome-extension://${'a'.repeat(32)}`,
    GOOGLE_ENABLED: 'false',
    SESSION_SECRET: Buffer.alloc(32, 45).toString('base64'),
    KINOPOISK_ENABLED: 'true',
    KINOPOISK_API_KEY: 'fixture-key',
    CATALOG_SCHEDULE_ENABLED: 'false',
  });
  const scheduler = new QuickMarkingScheduler(
    database,
    store,
    {} as QuickMarkingJobDispatcher,
    { job: JOB, period: QuickMarkingSchedulePeriod.Day, hourUtc: 0, minuteUtc: 0, enabled: false },
    false,
  );
  const runner = new QuickMarkingKinopoiskVoteRunner(store, database, environment, scheduler, {
    fetch: fakeFetch,
    paceMs: 0,
  });

  await runner.run(claimed!.job.id, new AbortController().signal);
}

/** Reads the stored vote counts of the test films. */
async function votes(ids: string[]): Promise<Array<number | null>> {
  const items = await database.catalogItem.findMany({ where: { id: { in: ids } } });

  return ids.map((id) => items.find((item) => item.id === id)!.kinopoiskVotes);
}

beforeAll(() => {
  database = createDatabaseClient(process.env.DATABASE_URL!);
  store = new QuickMarkingJobStore(database);
});

beforeEach(async () => {
  catalogIds = [];
  lookups = [];
  remaining = 200;
  afterLookup = async () => undefined;
  beforeToken = async () => undefined;
  buildId = randomUUID();
  await database.quickMarkingJob.deleteMany();
  await database.kinopoiskDayBudget.deleteMany();
  await database.providerPause.deleteMany({ where: { provider: 'catalog-poster-lookup' } });
  await database.quickMarkingJob.create({
    data: {
      id: buildId,
      job: QuickMarkingJobKind.QueueBuild,
      state: QuickMarkingJobState.Succeeded,
    },
  });
});

afterEach(async () => {
  await database.markQueueItem.deleteMany({ where: { buildId } });
  await database.catalogItem.deleteMany({ where: { id: { in: catalogIds } } });
  await database.quickMarkingJob.deleteMany();
  await database.kinopoiskDayBudget.deleteMany();
});

afterAll(async () => {
  await database.$disconnect();
});

test('a pass reads unread titles by TMDB votes, then old reads of queue titles only', async () => {
  const low = await film(901, 1);
  const top = await film(902, 100);
  const oldQueued = await film(903, 50, 91);
  const freshQueued = await film(904, 40, 89);
  const oldUnqueued = await film(905, 30, 91);
  await queue(oldQueued, 1);
  await queue(freshQueued, 2);

  await runPass();

  const own = lookups.flat().filter((id) => Number(id) > 900 && Number(id) < 906);
  // Unread titles come before old reads.
  expect(own).toEqual(['902', '901', '903']);
  expect(await votes([low, top, oldQueued, freshQueued, oldUnqueued])).toEqual([
    9010, 5, 9030, 5, 5,
  ]);
  const [budget] = await database.kinopoiskDayBudget.findMany();
  expect(budget).toMatchObject({ voteRequests: 1, posterRequests: 1, requestsUsed: 1 });
});

test('each asked title gets a read and keeps a missing count, and the next run skips it', async () => {
  const ids = [await film(902, 1), await film(909, 1), await film(906, 1)];

  await runPass();
  await database.quickMarkingJob.updateMany({
    where: { job: JOB },
    data: { state: QuickMarkingJobState.Succeeded },
  });
  await runPass();

  const own = lookups.flat().filter((tmdb) => ['902', '906', '909'].includes(tmdb));
  expect(own.sort()).toEqual(['902', '906', '909']);
  const items = await database.catalogItem.findMany({ where: { id: { in: ids } } });
  expect(items.map((item) => [item.kinopoiskVotes, item.kinopoiskVotesAt !== null])).toEqual([
    [5, true],
    [5, true],
    [5, true],
  ]);
});

test('a budget end between pages stores the read page and leaves the other titles unread', async () => {
  const ids = [await film(911, 2), await film(912, 1)];
  const budget = await usedBudget(0, 9);

  await runPass();

  expect(lookups.filter((batch) => batch.includes('911'))).toHaveLength(1);
  const items = await database.catalogItem.findMany({ where: { id: { in: ids } } });
  const byId = new Map(items.map((item) => [item.id, item]));
  expect(ids.map((id) => byId.get(id)!.kinopoiskVotes)).toEqual([9110, 5]);
  expect(ids.map((id) => byId.get(id)!.kinopoiskVotesAt !== null)).toEqual([true, false]);
  expect(await budget.voteRequestsToday()).toBe(10);
  expect(await store.latest(JOB)).toMatchObject({ state: 'queued', counts: { requests: 1 } });
});

test('a stop from another process prevents the next request', async () => {
  await film(901, 2);
  await film(910, 1, undefined, undefined, Category.Tv);
  const other = new QuickMarkingJobStore(database);
  afterLookup = async () => {
    await other.requestStop(JOB);
  };

  await runPass();

  expect(lookups).toHaveLength(1);
  expect(await store.latest(JOB)).toMatchObject({ state: 'cancelled', counts: { requests: 1 } });
});

test('a lookup pause of the poster worker is a wait that does not count as a provider pause', async () => {
  await film(901, 1);
  await startPause(database, 'catalog-poster-lookup', 600_000);

  for (let run = 0; run <= MAX_PROVIDER_PAUSES; run += 1) {
    await runPass();
    await database.quickMarkingJob.updateMany({
      where: { job: JOB },
      data: { runAfter: new Date() },
    });
  }

  expect(lookups).toEqual([]);
  expect(await store.latest(JOB)).toMatchObject({ state: 'queued', pauses: 0 });
});

test('a batch with more records than one page reads each page as a request of the budget', async () => {
  const ids = [await film(911, 2), await film(912, 1)];

  await runPass();

  const own = lookups.filter((batch) => batch.includes('911'));
  expect(own).toHaveLength(2);
  expect(await votes(ids)).toEqual([9110, 9120]);
  expect(await new KinopoiskDayBudget(database, 200).voteRequestsToday()).toBe(lookups.length);
});

/** Stores a token read with the used requests of the poster worker and the vote pass. */
async function usedBudget(workerRequests: number, voteRequests: number) {
  const budget = new KinopoiskDayBudget(database, 200);
  await budget.saveToken({
    requestsLimit: 200,
    requestsRemaining: 200,
    resetAt: new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString(),
  });
  await database.kinopoiskDayBudget.updateMany({
    data: { posterRequests: workerRequests + voteRequests, voteRequests },
  });

  return budget;
}

// The poster share is 100 of 200 requests: 90 for the poster worker and 10 for the vote pass.
test('the vote pass keeps its part when the poster worker used its own', async () => {
  await film(901, 1);
  const budget = await usedBudget(90, 0);

  expect(await budget.reservePosterRequest(50)).toBe(false);

  await runPass();

  expect(lookups).toHaveLength(1);
  expect(await budget.voteRequestsToday()).toBe(1);
});

test('a spent vote part makes the job wait, and the poster worker goes on', async () => {
  await film(901, 1);
  const budget = await usedBudget(0, 10);

  await runPass();

  expect(lookups).toEqual([]);
  expect(await store.latest(JOB)).toMatchObject({ state: 'queued', pauses: 0 });
  expect(await budget.reservePosterRequest(50)).toBe(true);
});

test('the reread takes queue titles with any poster, the first read only Kinopoisk ones', async () => {
  const other = 'https://image.tmdb.org/t/p/w342/a.jpg';
  const old = await film(907, 2, 91, other);
  const unread = await film(908, 1, undefined, other);
  await queue(old, 1);
  await queue(unread, 2);

  await runPass();

  expect(await votes([old, unread])).toEqual([9070, 5]);
});

test('an old read without a count is read again also outside the queue', async () => {
  const uncounted = await film(913, 1, 91);
  const counted = await film(914, 2, 91);
  await database.catalogItem.update({ where: { id: uncounted }, data: { kinopoiskVotes: null } });

  await runPass();

  expect(await votes([uncounted, counted])).toEqual([9130, 5]);
});

test('a small poster share still gives the vote pass one request', async () => {
  const budget = await usedBudget(0, 0);

  expect(budget.hasVotePart(0)).toBe(false);
  expect(await budget.reserveVoteRequest(1)).toBe(true);
  expect(await budget.reserveVoteRequest(1)).toBe(false);
});

test('a stop during the token read reserves no budget and sends no lookup', async () => {
  await film(901, 1);
  const other = new QuickMarkingJobStore(database);
  beforeToken = async () => {
    await other.requestStop(JOB);
  };

  await runPass();

  expect(lookups).toEqual([]);
  expect(await new KinopoiskDayBudget(database, 200).voteRequestsToday()).toBe(0);
});
