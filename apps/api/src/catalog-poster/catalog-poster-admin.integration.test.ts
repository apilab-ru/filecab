import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Category, Granularity, type CatalogPosterAdminStatus } from '@filecab/contracts';
import { validateEnvironment } from '../config/environment';
import { createApiApplication } from '../http/application';
import { AuthService, type SessionTokens } from '../auth/auth.service';
import {
  AuthClient,
  credentialHash,
  randomCredential,
  verifierChallenge,
} from '../auth/credentials';

const prefix = `catalog-poster-admin-${randomUUID()}`;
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

const catalogIds: string[] = [];
const pauseNames = ['tmdb', 'tmdb-image', 'catalog-poster-lookup', 'catalog-poster-worker'];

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

/** Deletes the rows that the response counts. */
async function clearState(): Promise<void> {
  await auth.database.catalogPoster.deleteMany();
  await auth.database.catalogItem.deleteMany({ where: { id: { in: catalogIds } } });
  await auth.database.kinopoiskDayBudget.deleteMany();
  await auth.database.providerPause.deleteMany({ where: { provider: { in: pauseNames } } });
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
      poster: { pollMs: null },
    },
  });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  auth = app.get(AuthService);
  operator = await login('operator');
  environment.catalog.operatorAccountIds.push(operator.ownerId);
});

afterAll(async () => {
  if (auth) {
    await clearState();
    await auth.database.user.deleteMany({ where: { googleSubject: { startsWith: prefix } } });
    await auth.database.loginAttempt.deleteMany({ where: { stateHash: { in: stateHashes } } });
  }

  await app?.close();
});

test('posters is closed to an account that is not an operator', async () => {
  const other = await login('plain');

  expect((await read('posters', other)).status).toBe(403);
});

test('posters counts the files, lists the budget days and only the running pauses', async () => {
  await clearState();
  const files = [
    { state: 'stored', origin: 'worker', pinned: true },
    { state: 'stored', origin: 'resolve', pinned: false },
    { state: 'downloading', origin: 'worker', pinned: false },
  ];

  for (const file of files) {
    const catalogId = randomUUID();
    catalogIds.push(catalogId);
    await auth.database.catalogItem.create({
      data: {
        id: catalogId,
        category: Category.Films,
        granularity: Granularity.Film,
        snapshot: {},
      },
    });
    await auth.database.catalogPoster.create({ data: { catalogId, ...file } });
  }

  const now = Date.now();
  // The oldest row is outside the period.
  await auth.database.kinopoiskDayBudget.createMany({
    data: [1, -1, -40].map((age) => ({
      resetAt: new Date(now + age * DAY_MS),
      requestsLimit: 200,
      requestsUsed: age + 50,
    })),
  });
  // An ended cooldown and a running job lease stay out of the response.
  await auth.database.providerPause.createMany({
    data: [
      { provider: 'tmdb', pausedUntil: new Date(now + DAY_MS) },
      { provider: 'tmdb-image', pausedUntil: new Date(now - DAY_MS) },
      { provider: 'catalog-poster-worker', pausedUntil: new Date(now + DAY_MS) },
    ],
  });

  const status = (await (await read('posters')).json()) as CatalogPosterAdminStatus;

  expect(status.files).toEqual({
    states: { downloading: 1, stored: 2 },
    origins: { worker: 2, resolve: 1 },
    pinned: 1,
  });
  expect(status.kinopoiskDays.map((day) => day.requestsUsed)).toEqual([49, 51]);
  expect(status.kinopoiskToday).toMatchObject({ requestsUsed: 51 });
  expect(status.pauses.map((pause) => pause.provider)).toEqual(['tmdb']);
});
