import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { CatalogImportQueue, CatalogJobDaily, CatalogJobHistory } from '@filecab/contracts';
import { validateEnvironment } from '../config/environment';
import { createApiApplication } from '../http/application';
import { AuthService, type SessionTokens } from '../auth/auth.service';
import {
  AuthClient,
  credentialHash,
  randomCredential,
  verifierChallenge,
} from '../auth/credentials';

const prefix = `catalog-jobs-${randomUUID()}`;
const secret = Buffer.alloc(32, 44).toString('base64');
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
const DAY_MS = 24 * 60 * 60 * 1000;

let app: NestExpressApplication;
let auth: AuthService;
let base: string;
let operator: SessionTokens;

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

/** Sends an authenticated read. */
function read(path: string, tokens: SessionTokens = operator): Promise<Response> {
  return fetch(`${base}/api/v1/catalog/admin/${path}`, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  });
}

/** Stores a finished description job with fixed times. */
async function storedJob(
  createdAt: number,
  values: { state?: string; seconds?: number; counts?: object; entries?: number } = {},
): Promise<string> {
  const { state = 'succeeded', seconds = 60, counts = {}, entries = 0 } = values;
  const id = randomUUID();
  await auth.database.$executeRaw`
    INSERT INTO "CatalogEnrichmentJob"
      ("id", "provider", "state", "counts", "entries", "pauses", "createdAt", "finishedAt")
    VALUES (${id}::uuid, 'smotret', ${state}, ${JSON.stringify(counts)}::jsonb, ${entries}, 1,
      ${new Date(createdAt).toISOString()}::timestamptz,
      ${new Date(createdAt + seconds * 1000).toISOString()}::timestamptz)`;

  return id;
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
    catalogModules: { import: { pollMs: null }, enrichment: { pollMs: null } },
  });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  auth = app.get(AuthService);
  operator = await login('operator');
  environment.catalog.operatorAccountIds.push(operator.ownerId);
});

beforeEach(async () => {
  await auth.database.catalogEnrichmentJob.deleteMany();
  await auth.database.catalogImportEntry.deleteMany({ where: { source: 'tmdb' } });
});

afterAll(async () => {
  if (auth) {
    await auth.database.catalogEnrichmentJob.deleteMany();
    await auth.database.catalogImportEntry.deleteMany({ where: { source: 'tmdb' } });
    await auth.database.user.deleteMany({ where: { googleSubject: { startsWith: prefix } } });
    await auth.database.loginAttempt.deleteMany({ where: { stateHash: { in: stateHashes } } });
  }

  await app?.close();
});

test.each(['import/queue?provider=tmdb', 'jobs?type=import', 'jobs/daily?type=import'])(
  '%s is closed to an account that is not an operator',
  async (path) => {
    const other = await login('plain');

    expect((await read(path, other)).status).toBe(403);
  },
);

test('the queue counts titles by category, and only TMDB has a queue', async () => {
  const titles = [
    ['movie/1', 'films', 'pending', false],
    ['movie/2', 'films', 'pending', true],
    ['movie/3', 'films', 'imported', true],
    ['tv/1', 'tv', 'skipped', false],
    ['tv/2', 'tv', 'missing', false],
  ] as const;
  await auth.database.catalogImportEntry.createMany({
    data: titles.map(([externalId, category, state, newRelease]) => ({
      source: 'tmdb',
      externalId,
      category,
      state,
      newRelease,
    })),
  });

  const queue = (await (await read('import/queue?provider=tmdb')).json()) as CatalogImportQueue;

  expect(queue.categories).toEqual([
    { category: 'films', pending: 2, imported: 1, skipped: 0, missing: 0, newReleasePending: 1 },
    { category: 'tv', pending: 0, imported: 0, skipped: 1, missing: 1, newReleasePending: 0 },
  ]);
  expect((await read('import/queue?provider=smotret')).status).toBe(400);
});

test('jobs pages return each job one time, newest first', async () => {
  const start = Date.UTC(2026, 0, 1);
  const oldest = await storedJob(start);
  // Two jobs with the same start time, at a page boundary.
  const twins = [await storedJob(start + 1000), await storedJob(start + 1000)].sort().reverse();
  const newest = await storedJob(start + 2000, { seconds: 90 });
  const pages: CatalogJobHistory[] = [];
  let cursor: string | null = null;

  do {
    const next = cursor ? `&cursor=${cursor}` : '';
    const response = await read(`jobs?type=enrichment&limit=2${next}`);
    const page = (await response.json()) as CatalogJobHistory;
    pages.push(page);
    cursor = page.nextCursor;
  } while (cursor);

  const items = pages.flatMap((page) => page.items);
  expect(items.map((item) => item.jobId)).toEqual([newest, ...twins, oldest]);
  expect(pages).toHaveLength(2);
  expect(items[0]!.durationSeconds).toBe(90);
});

test('jobs/daily returns each UTC day of the period and sums the jobs of a day', async () => {
  const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;
  await storedJob(today - DAY_MS - 1, { counts: { enriched: 2 }, entries: 3, seconds: 10 });
  await storedJob(today - 2 * DAY_MS, {
    state: 'failed',
    counts: { enriched: 1, failed: 4 },
    entries: 1,
    seconds: 20,
  });
  // The first instant of the period, then the last instant before it.
  await storedJob(today - 3 * DAY_MS);
  await storedJob(today - 3 * DAY_MS - 1, { entries: 100 });

  const response = await read('jobs/daily?type=enrichment&days=4');
  const { days } = (await response.json()) as CatalogJobDaily;
  const dates = [3, 2, 1, 0].map((age) =>
    new Date(today - age * DAY_MS).toISOString().slice(0, 10),
  );

  expect(days.map((day) => day.date)).toEqual(dates);
  expect(days.map((day) => day.runs)).toEqual([1, 2, 0, 0]);
  expect(days[1]).toMatchObject({
    states: { succeeded: 1, failed: 1, cancelled: 0 },
    counts: { enriched: 3, failed: 4 },
    entries: 4,
    pauses: 2,
    durationSeconds: 30,
  });
  expect(days[3]).toMatchObject({ runs: 0, counts: {}, entries: 0, pauses: 0, durationSeconds: 0 });
});
