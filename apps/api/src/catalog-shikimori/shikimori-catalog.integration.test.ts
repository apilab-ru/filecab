import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import {
  ApiErrorCode,
  Category,
  emptySnapshot,
  Granularity,
  QuickMarkingJobKind,
  ReleaseState,
  type ServerEntry,
  type Snapshot,
} from '@filecab/contracts';
import naruto from '../catalog/fixtures/quick-marking-shikimori-graphql-naruto.json';
import { createDatabaseClient } from '../database/client';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import { LibraryMutationService } from '../library/mutation.service';
import { ProviderRateLimiter, type RateShare } from '../list-sync/provider-rate-limiter';
import type { QuickMarkingJobDispatcher } from '../mark-queue/quick-marking-job-dispatcher';
import { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import { scheduledQuickMarkingJob } from '../mark-queue/quick-marking-scheduler';
import type { ShikimoriCatalogClient, ShikimoriGraphqlAnime } from './models/shikimori-catalog';
import {
  graphqlAnimes,
  ShikimoriCatalogDenied,
  ShikimoriGraphqlClient,
} from './shikimori-catalog.client';
import { ShikimoriCatalogRunner } from './shikimori-catalog-runner';
import { ShikimoriCatalogScheduler } from './shikimori-catalog-scheduler';
import { SHIKIMORI_CATALOG_DENIED_REASON, ShikimoriCatalogStore } from './shikimori-catalog-store';

const prefix = `shikimori-catalog-${randomUUID()}`;

const FIXTURE_ANIMES = graphqlAnimes(naruto.body);

let database: PrismaClient;
let jobs: QuickMarkingJobStore;
let mutations: LibraryMutationService;

/** The owner of the library entry of this file. */
const ownerId = randomUUID();

/** Answers the requests of the stubbed client. Other tests can leave other references. */
let answer: (ids: string[]) => ShikimoriGraphqlAnime[];

/** The requested ID lists. */
let requests: string[][];

const client: ShikimoriCatalogClient = {
  animes: async (ids) => {
    requests.push(ids);

    return answer(ids);
  },
};

/** Adds an anime catalog item with a `shikimori` reference. */
async function anime(shikimoriId: string, values: object = {}): Promise<string> {
  const id = randomUUID();
  await database.catalogItem.create({
    data: {
      id,
      category: Category.Anime,
      granularity: Granularity.Series,
      snapshot: { ...emptySnapshot(), titles: { en: `${prefix} ${shikimoriId}` } } as object,
      ...values,
      references: { create: { source: 'shikimori', externalId: shikimoriId } },
    },
  });

  return id;
}

/** Creates and claims a Shikimori job, as the dispatcher does. */
async function claimedJob(): Promise<string> {
  const { jobId } = await jobs.create(QuickMarkingJobKind.Shikimori);
  expect(await jobs.claim(QuickMarkingJobKind.Shikimori)).not.toBeNull();

  return jobId;
}

/** Returns the stored Shikimori fields of a catalog item. */
function stored(id: string) {
  return database.catalogItem.findUniqueOrThrow({
    where: { id },
    select: {
      shikimoriViewers: true,
      franchise: true,
      releaseState: true,
      isAdult: true,
      prequelIds: true,
      shikimoriKind: true,
      releaseDate: true,
    },
  });
}

/** The Shikimori IDs of this file: the fixture and the batch of the 403 test. */
const TEST_SHIKIMORI_IDS = [
  ...FIXTURE_ANIMES.map((item) => item.id),
  ...Array.from({ length: 51 }, (_, index) => String(900_000 + index)),
];

/** Removes the rows of this file, also the rows of an interrupted earlier run. */
async function clear(): Promise<void> {
  await database.quickMarkingJob.deleteMany({ where: { job: QuickMarkingJobKind.Shikimori } });
  await database.catalogItem.deleteMany({
    where: {
      references: { some: { source: 'shikimori', externalId: { in: TEST_SHIKIMORI_IDS } } },
    },
  });
  await database.providerRequestSlot.deleteMany({ where: { provider: { startsWith: prefix } } });
}

beforeAll(() => {
  database = createDatabaseClient(process.env.DATABASE_URL!);
  jobs = new QuickMarkingJobStore(database);
  mutations = new LibraryMutationService(database);
});

beforeEach(async () => {
  answer = () => [];
  requests = [];
  await clear();
});

afterAll(async () => {
  await database.user.deleteMany({ where: { id: ownerId } });
  await clear();
  await database.$disconnect();
});

test('a run writes the Shikimori fields by reference and keeps missing values', async () => {
  const first = await anime('20');
  const sequel = await anime('1735', {
    releaseDate: new Date('2007-01-01T00:00:00Z'),
    shikimoriViewers: 5,
  });
  const missing = await anime('11405', { franchise: 'shikimori:kept', shikimoriViewers: 7 });
  answer = (ids) => FIXTURE_ANIMES.filter((item) => ids.includes(item.id) && item.id !== '11405');
  const runner = new ShikimoriCatalogRunner(
    jobs,
    new ShikimoriCatalogStore(database),
    mutations,
    client,
  );
  const jobId = await claimedJob();

  await runner.run(jobId, new AbortController().signal);

  expect(requests.flat()).toEqual(expect.arrayContaining(['11405', '1735', '20']));
  expect(await stored(sequel)).toEqual({
    shikimoriViewers: 201472,
    franchise: 'shikimori:naruto',
    releaseState: ReleaseState.Complete,
    isAdult: false,
    prequelIds: [first],
    shikimoriKind: 'tv',
    // The stored release date stays.
    releaseDate: new Date('2007-01-01T00:00:00Z'),
  });
  expect(await stored(first)).toMatchObject({
    franchise: 'shikimori:naruto',
    prequelIds: [],
    releaseDate: new Date('2002-10-03T00:00:00Z'),
  });
  // The year goes to the snapshot and to its search column.
  expect(
    await database.catalogItem.findUniqueOrThrow({
      where: { id: first },
      select: { year: true, snapshot: true },
    }),
  ).toMatchObject({ year: 2002, snapshot: { year: 2002, titles: { en: `${prefix} 20` } } });
  expect(await stored(missing)).toMatchObject({
    franchise: 'shikimori:kept',
    shikimoriViewers: 7,
  });
  expect(await jobs.latest(QuickMarkingJobKind.Shikimori)).toMatchObject({
    counts: { updated: 2, requests: requests.length },
  });
});

test('a filled year goes to the library entries of the title', async () => {
  const catalogId = await anime('20');
  await database.user.create({ data: { id: ownerId, googleSubject: `shikimori-${ownerId}` } });
  await database.userLibrary.create({ data: { ownerId } });
  const item = await database.catalogItem.findUniqueOrThrow({ where: { id: catalogId } });
  const entry: ServerEntry = await mutations.create(ownerId, {
    category: Category.Anime,
    entryId: randomUUID(),
    catalogId,
    fields: {},
    snapshot: item.snapshot as unknown as Snapshot,
  });
  answer = (ids) => FIXTURE_ANIMES.filter((record) => ids.includes(record.id));
  const runner = new ShikimoriCatalogRunner(
    jobs,
    new ShikimoriCatalogStore(database),
    mutations,
    client,
  );

  await runner.run(await claimedJob(), new AbortController().signal);

  const published = await mutations.get(ownerId, entry.entryId);
  expect(published.snapshot.year).toBe(2002);
  expect(published.serverVersion).not.toBe(entry.serverVersion);
  expect(await jobs.latest(QuickMarkingJobKind.Shikimori)).toMatchObject({ entries: 1 });
});

test('a rejected write fails only its record', async () => {
  const first = await anime('20');
  const rejected = await anime('1735');
  answer = (ids) => FIXTURE_ANIMES.filter((item) => ids.includes(item.id));
  const store = new ShikimoriCatalogStore(database);
  const write = store.write.bind(store);
  store.write = async (catalogId, ...rest) => {
    if (catalogId === rejected)
      throw new Prisma.PrismaClientKnownRequestError('Value out of range', {
        code: 'P2020',
        clientVersion: 'test',
      });

    return write(catalogId, ...rest);
  };
  const runner = new ShikimoriCatalogRunner(jobs, store, mutations, client);

  await runner.run(await claimedJob(), new AbortController().signal);

  expect((await stored(first)).franchise).toBe('shikimori:naruto');
  expect((await stored(rejected)).franchise).toBeNull();
  expect(await jobs.latest(QuickMarkingJobKind.Shikimori)).toMatchObject({
    counts: { updated: 1, failed: 1 },
  });
});

test('the schedule starts no job after HTTP 403 until an operator starts one', async () => {
  const { jobId } = await jobs.create(QuickMarkingJobKind.Shikimori);
  await database.quickMarkingJob.update({
    where: { id: jobId },
    data: { state: 'failed', error: SHIKIMORI_CATALOG_DENIED_REASON },
  });
  await database.catalogScheduledRun.deleteMany({
    where: { job: scheduledQuickMarkingJob(QuickMarkingJobKind.Shikimori) },
  });
  const scheduler = new ShikimoriCatalogScheduler(
    database,
    jobs,
    { wake: () => {} } as QuickMarkingJobDispatcher,
    true,
    false,
  );

  await scheduler.tick();

  expect((await jobs.latest(QuickMarkingJobKind.Shikimori))?.jobId).toBe(jobId);

  await jobs.create(QuickMarkingJobKind.Shikimori);
  await database.quickMarkingJob.updateMany({
    where: { job: QuickMarkingJobKind.Shikimori, state: 'queued' },
    data: { state: 'succeeded' },
  });
  await scheduler.tick();

  expect((await jobs.latest(QuickMarkingJobKind.Shikimori))?.state).toBe('queued');
  await database.catalogScheduledRun.deleteMany({
    where: { job: scheduledQuickMarkingJob(QuickMarkingJobKind.Shikimori) },
  });
});

test('HTTP 403 fails the job, and the next job continues at its cursor', async () => {
  // 51 references: at least one batch succeeds before the denied batch.
  for (let index = 0; index < 51; index += 1) await anime(String(900_000 + index));

  answer = (ids) => {
    if (ids.includes('900050')) throw new ShikimoriCatalogDenied();

    return [];
  };
  const runner = new ShikimoriCatalogRunner(
    jobs,
    new ShikimoriCatalogStore(database),
    mutations,
    client,
  );
  const denied = await claimedJob();
  const error = await runner.run(denied, new AbortController().signal).catch((caught) => caught);

  expect(error).toBeInstanceOf(ApiException);
  expect((error as ApiException).code).toBe(ApiErrorCode.Forbidden);

  // The dispatcher saves the failure with the safe reason.
  await database.quickMarkingJob.update({
    where: { id: denied },
    data: { state: 'failed', error: SHIKIMORI_CATALOG_DENIED_REASON, lockedUntil: null },
  });
  const deniedBatch = requests.at(-1);
  const deniedRequests = requests.length;
  answer = () => [];
  const next = await claimedJob();

  await runner.run(next, new AbortController().signal);

  expect(deniedRequests).toBeGreaterThan(1);
  expect(requests[deniedRequests]).toEqual(deniedBatch);
});

test('a stop from another instance during the slot wait prevents the next request', async () => {
  for (let index = 0; index < 51; index += 1) await anime(String(900_000 + index));

  const otherInstance = new QuickMarkingJobStore(database);
  let slots = 0;
  let sent = 0;
  const gate = {
    acquire: async () => {
      slots += 1;

      if (slots === 2) await otherInstance.requestStop(QuickMarkingJobKind.Shikimori);
    },
  };
  const fetcher: typeof fetch = async () => {
    sent += 1;

    return Response.json({ data: { animes: [] } });
  };
  const runner = new ShikimoriCatalogRunner(
    jobs,
    new ShikimoriCatalogStore(database),
    mutations,
    new ShikimoriGraphqlClient('https://shikimori.test', 'filecab-test', gate, fetcher),
  );

  await runner.run(await claimedJob(), new AbortController().signal);

  expect(slots).toBe(2);
  expect(sent).toBe(1);
  expect(await jobs.latest(QuickMarkingJobKind.Shikimori)).toMatchObject({
    counts: { requests: 1 },
  });
});

test('the catalog job share leaves the next free slot to list synchronization', async () => {
  const provider = `${prefix}-rate`;
  const windows = [{ windowMs: 1000, max: 3 }];
  const share: RateShare = { key: `${prefix}-share`, windows: [{ windowMs: 1000, max: 1 }] };
  const listSync = new ProviderRateLimiter(database, provider, windows);
  const catalogJob = new ProviderRateLimiter(database, provider, windows, share);

  await catalogJob.acquire();
  let started = Date.now();
  // The share is full, but list synchronization still gets its slots at once.
  await listSync.acquire();
  await listSync.acquire();

  expect(Date.now() - started).toBeLessThan(500);

  // The provider window has one free slot. It stays for list synchronization.
  await database.providerRequestSlot.deleteMany({ where: { provider: share.key } });
  started = Date.now();
  await catalogJob.acquire();

  expect(Date.now() - started).toBeGreaterThanOrEqual(400);
});
