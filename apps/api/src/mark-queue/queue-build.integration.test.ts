import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  CATALOG_ITEMS_BATCH_MAX,
  Category,
  Granularity,
  MarkSubjectKind,
  QuickMarkingJobKind,
  QuickMarkingJobState,
  type CatalogItemsBatch,
} from '@filecab/contracts';
import { validateEnvironment } from '../config/environment';
import { createApiApplication } from '../http/application';
import { AuthService, type SessionTokens } from '../auth/auth.service';
import {
  AuthClient,
  credentialHash,
  randomCredential,
  verifierChallenge,
} from '../auth/credentials';
import type { Prisma } from '../generated/prisma/client';
import { QuickMarkingJobDispatcher } from './quick-marking-job-dispatcher';
import { QuickMarkingJobStore } from './quick-marking-job-store';
import type { QueueTile } from './models/queue-build';
import { QueueBuildStore } from './queue-build-store';

const prefix = `mark-queue-${randomUUID()}`;
const secret = Buffer.alloc(32, 45).toString('base64');
const environment = validateEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
  EXTENSION_ORIGINS: `chrome-extension://${'a'.repeat(32)}`,
  GOOGLE_ENABLED: 'true',
  GOOGLE_CLIENT_ID: 'fixture-client',
  GOOGLE_CLIENT_SECRET: 'fixture-secret',
  GOOGLE_CALLBACK_URL: 'http://127.0.0.1:3001/api/v1/auth/google/callback',
  SESSION_SECRET: secret,
  CATALOG_OPERATOR_ACCOUNT_IDS: '',
});
const stateHashes: string[] = [];
const franchise = `shikimori:${prefix}`;
const ids = {
  film: randomUUID(),
  unreleased: randomUUID(),
  series: randomUUID(),
  movie: randomUUID(),
};

let app: NestExpressApplication;
let auth: AuthService;
let base: string;
let user: SessionTokens;

/** Authenticates a fixture account through the real login and exchange boundary. */
async function login(subject: string): Promise<SessionTokens> {
  const verifier = randomCredential();
  const attempt = randomCredential();
  const started = await auth.start(
    AuthClient.Extension,
    `https://${'a'.repeat(32)}.chromiumapp.org/filecab`,
    verifierChallenge(verifier),
    attempt,
  );
  const state = new URL(started.url).searchParams.get('state')!;
  stateHashes.push(credentialHash(state, secret));
  const returned = await auth.callback(state, started.binding, `${prefix}-${subject}`);

  return auth.exchange(new URL(returned.returnTo).searchParams.get('code')!, attempt, verifier);
}

/** Reads catalog items through the batch route. */
function batch(catalogIds: string[], tokens: SessionTokens | null = user): Promise<Response> {
  return fetch(`${base}/api/v1/catalog/items/batch`, {
    method: 'POST',
    headers: {
      ...(tokens ? { Authorization: `Bearer ${tokens.accessToken}` } : {}),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ catalogIds }),
  });
}

/** Runs a queue build to its end. */
async function build(): Promise<string> {
  const store = app.get(QuickMarkingJobStore);
  const job = await store.create(QuickMarkingJobKind.QueueBuild);
  await app.get(QuickMarkingJobDispatcher).tick();

  return job.jobId;
}

/** Records a succeeded TMDB detail pass, which the film and TV queues need. */
async function tmdbDetailsDone(): Promise<void> {
  await auth.database.quickMarkingJob.create({
    data: {
      id: randomUUID(),
      job: QuickMarkingJobKind.TmdbDetails,
      state: QuickMarkingJobState.Succeeded,
    },
  });
}

/** Builds a film tile of a build. */
function filmTile(catalogId: string, rank: number): QueueTile {
  return {
    category: Category.Films,
    rank,
    subjectKind: MarkSubjectKind.Title,
    subjectId: catalogId,
    catalogId,
    memberIds: [],
    year: 2001,
    genreKeys: [],
    productionCountries: [],
    releaseState: null,
    viewers: 1,
    predecessorIds: [],
  };
}

/** Returns the rows of the seeded titles, by build. */
function seededRows() {
  return auth.database.markQueueItem.findMany({
    where: { catalogId: { in: Object.values(ids) } },
    select: { buildId: true, subjectId: true, catalogId: true, year: true, memberIds: true },
  });
}

beforeAll(async () => {
  app = await createApiApplication(environment, {
    diagnostic: () => {},
    google: {
      authorizationUrl: (state) => `https://accounts.google.com/?state=${state}`,
      exchange: async (code) => ({ subject: code, email: null }),
    },
    listSync: { adapters: [], pollMs: null },
    catalogMatch: { pollMs: null },
    catalogRefresh: { pollMs: null },
    catalogModules: {
      import: { pollMs: null },
      enrichment: { pollMs: null },
      markQueue: { pollMs: null },
    },
  });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  auth = app.get(AuthService);
  user = await login('user');
  const items: Prisma.CatalogItemCreateManyInput[] = [
    {
      id: ids.film,
      category: Category.Films,
      granularity: Granularity.Film,
      snapshot: { titles: { en: 'Film' } },
      year: 2001,
      kinopoiskVotes: 5_000,
    },
    {
      id: ids.unreleased,
      category: Category.Films,
      granularity: Granularity.Film,
      snapshot: {},
      year: 2001,
      releaseDate: new Date('2999-01-01'),
      kinopoiskVotes: 5_000,
    },
    {
      id: ids.series,
      category: Category.Anime,
      granularity: Granularity.Series,
      snapshot: {},
      year: 2002,
      releaseDate: new Date('2002-10-03'),
      shikimoriKind: 'tv',
      shikimoriViewers: 100,
      franchise,
    },
    {
      id: ids.movie,
      category: Category.Anime,
      granularity: Granularity.Film,
      snapshot: {},
      year: 2004,
      releaseDate: new Date('2004-08-21'),
      shikimoriKind: 'movie',
      shikimoriViewers: 300,
      franchise,
    },
  ];
  await auth.database.catalogItem.createMany({ data: items });
});

beforeEach(async () => {
  await auth.database.markQueueItem.deleteMany();
  await auth.database.quickMarkingJob.deleteMany();
  await tmdbDetailsDone();
});

afterAll(async () => {
  if (auth) {
    await auth.database.markQueueItem.deleteMany();
    await auth.database.quickMarkingJob.deleteMany();
    await auth.database.catalogItem.deleteMany({ where: { id: { in: Object.values(ids) } } });
    await auth.database.user.deleteMany({ where: { googleSubject: { startsWith: prefix } } });
    await auth.database.loginAttempt.deleteMany({ where: { stateHash: { in: stateHashes } } });
  }

  await app?.close();
});

test('a build stores the tiles, counts them and deletes the rows of the other builds', async () => {
  const first = await build();
  const second = await build();
  const rows = await seededRows();

  expect(rows).toHaveLength(2);
  expect(new Set(rows.map((row) => row.buildId))).toEqual(new Set([second]));
  expect(rows).toContainEqual(
    expect.objectContaining({ subjectId: ids.film, catalogId: ids.film }),
  );
  expect(rows).toContainEqual(
    expect.objectContaining({
      subjectId: franchise,
      catalogId: ids.series,
      year: 2002,
      memberIds: [ids.series, ids.movie],
    }),
  );

  const job = await app.get(QuickMarkingJobStore).latest(QuickMarkingJobKind.QueueBuild);

  expect(job?.jobId).toBe(second);
  expect(job?.state).toBe(QuickMarkingJobState.Succeeded);
  expect(job?.counts[Category.Films]).toBeGreaterThanOrEqual(1);
  expect(job?.counts[Category.Anime]).toBeGreaterThanOrEqual(1);
  expect(await auth.database.markQueueItem.count({ where: { buildId: first } })).toBe(0);
});

test('a failed build deletes its own rows and keeps the last queue', async () => {
  const current = await build();
  const failing = vi
    .spyOn(QueueBuildStore.prototype, 'publish')
    .mockRejectedValueOnce(new Error('fixture failure'));

  try {
    const failed = await build();

    expect(
      await app.get(QuickMarkingJobStore).latest(QuickMarkingJobKind.QueueBuild),
    ).toMatchObject({ jobId: failed, state: QuickMarkingJobState.Failed });
    expect(await auth.database.markQueueItem.count({ where: { buildId: failed } })).toBe(0);
    expect(new Set((await seededRows()).map((row) => row.buildId))).toEqual(new Set([current]));
  } finally {
    failing.mockRestore();
  }
});

test('before a succeeded TMDB detail pass, a build has only anime', async () => {
  await auth.database.quickMarkingJob.deleteMany();
  await build();

  const rows = await seededRows();

  expect(rows.map((row) => row.subjectId)).toEqual([franchise]);
});

test('a process that lost the build job cannot write, discard or publish it', async () => {
  const current = await build();
  const jobs = app.get(QuickMarkingJobStore);
  const stale = new QueueBuildStore(auth.database, jobs);
  const { jobId } = await jobs.create(QuickMarkingJobKind.QueueBuild);
  await jobs.claim(QuickMarkingJobKind.QueueBuild);

  expect(await stale.write(jobId, [filmTile(ids.film, 1)])).toBe(true);

  await auth.database.$executeRaw`
    UPDATE "QuickMarkingJob" SET "lockedUntil" = now() - interval '1 second'
    WHERE "id" = ${jobId}::uuid`;
  // Another instance takes the expired job.
  const other = new QuickMarkingJobStore(auth.database);

  expect(await other.claim(QuickMarkingJobKind.QueueBuild)).not.toBeNull();
  expect(await stale.write(jobId, [filmTile(ids.movie, 2)])).toBe(false);

  await stale.discard(jobId);
  await jobs.addCounts(jobId, { updated: 1 });

  expect(await stale.publish(jobId, {})).toBe(false);
  expect(await jobs.isRunning(jobId)).toBe(false);
  expect(await other.isRunning(jobId)).toBe(true);
  expect(await auth.database.markQueueItem.count({ where: { buildId: jobId } })).toBe(1);
  expect(await auth.database.markQueueItem.count({ where: { buildId: current } })).toBeGreaterThan(
    0,
  );
  expect((await jobs.latest(QuickMarkingJobKind.QueueBuild))?.counts).toEqual({});
  jobs.release(jobId);
});

test('a write queued during a renewal uses the renewed lock', async () => {
  const jobs = app.get(QuickMarkingJobStore);
  const { jobId } = await jobs.create(QuickMarkingJobKind.QueueBuild);
  const claimed = (await jobs.claim(QuickMarkingJobKind.QueueBuild))!;
  await new Promise((resolve) => setTimeout(resolve, 5));

  const [renewed] = await Promise.all([
    claimed.lease.renew(),
    jobs.addCounts(jobId, { updated: 1 }),
  ]);

  expect(renewed).toBe(true);
  expect((await jobs.latest(QuickMarkingJobKind.QueueBuild))?.counts).toEqual({ updated: 1 });
  jobs.release(jobId);
});

test('the batch route returns known items in the request order to a signed-in user', async () => {
  const response = await batch([ids.movie, randomUUID(), ids.film, ids.movie]);
  const body = (await response.json()) as CatalogItemsBatch;

  expect(response.status).toBe(200);
  expect(body.items.map((item) => item.catalogId)).toEqual([ids.movie, ids.film]);
  expect(body.items[1]).toHaveProperty('releaseState');
  expect(body.items[1]).not.toHaveProperty('kinopoiskVotes');
});

test('the batch route needs a sign-in and takes at most 50 IDs', async () => {
  expect((await batch([ids.film], null)).status).toBe(401);

  const many = Array.from({ length: CATALOG_ITEMS_BATCH_MAX + 1 }, () => randomUUID());

  expect((await batch(many)).status).toBe(400);
  expect((await batch(['not-an-id'])).status).toBe(400);
});
