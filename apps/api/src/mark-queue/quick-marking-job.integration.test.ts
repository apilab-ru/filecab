import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  QuickMarkingJobKind,
  QuickMarkingJobState,
  type QuickMarkingJobStatus,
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
import { QuickMarkingJobDispatcher } from './quick-marking-job-dispatcher';
import { QUICK_MARKING_JOB_RUNNERS, type QuickMarkingJobRunner } from './quick-marking-job-runner';
import { QuickMarkingJobStore } from './quick-marking-job-store';

const prefix = `quick-marking-jobs-${randomUUID()}`;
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

/** Sends an operator write to the quick marking routes. */
function send(path: string, body: object): Promise<Response> {
  return fetch(`${base}/api/v1/catalog/admin/quick-marking${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${operator.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

/** Reads the status of a write or a read. */
async function status(response: Response): Promise<QuickMarkingJobStatus> {
  return (await response.json()) as QuickMarkingJobStatus;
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
  operator = await login('operator');
  environment.catalog.operatorAccountIds.push(operator.ownerId);
});

beforeEach(async () => {
  await auth.database.quickMarkingJob.deleteMany();
  app.get<QuickMarkingJobRunner[]>(QUICK_MARKING_JOB_RUNNERS).length = 0;
});

afterAll(async () => {
  if (auth) {
    await auth.database.quickMarkingJob.deleteMany();
    await auth.database.user.deleteMany({ where: { googleSubject: { startsWith: prefix } } });
    await auth.database.loginAttempt.deleteMany({ where: { stateHash: { in: stateHashes } } });
  }

  await app?.close();
});

test('a second start returns the active job, and a stop cancels it', async () => {
  const job = QuickMarkingJobKind.QueueBuild;
  const first = await status(await send('', { job }));
  const second = await status(await send('', { job }));

  expect(first.job?.state).toBe(QuickMarkingJobState.Queued);
  expect(second.job?.jobId).toBe(first.job?.jobId);

  const stopped = await status(await send('/stop', { job }));

  expect(stopped.job?.state).toBe(QuickMarkingJobState.Cancelled);
  expect((await status(await send('', { job }))).job?.jobId).not.toBe(first.job?.jobId);
});

test('an unknown or missing job is rejected', async () => {
  expect((await read('quick-marking?job=other')).status).toBe(400);
  expect((await read('quick-marking')).status).toBe(400);
  expect((await send('', { job: 'other' })).status).toBe(400);
  expect((await send('/stop', {})).status).toBe(400);
});

test('a runner refusal stops the start with its reason', async () => {
  app.get<QuickMarkingJobRunner[]>(QUICK_MARKING_JOB_RUNNERS).push({
    job: QuickMarkingJobKind.TmdbDetails,
    run: async () => {},
    canStart: async () => 'Run the vote pass first',
  });

  const response = await send('', { job: QuickMarkingJobKind.TmdbDetails });

  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ message: 'Run the vote pass first' });
});

test('a runner adds counts and waits, then the job finishes', async () => {
  const store = app.get(QuickMarkingJobStore);
  const job = QuickMarkingJobKind.TmdbVotes;
  let runs = 0;
  app.get<QuickMarkingJobRunner[]>(QUICK_MARKING_JOB_RUNNERS).push({
    job,
    run: async (jobId) => {
      await store.addCounts(jobId, { updated: 2 }, 1);

      if (runs++ === 0) await store.pause(jobId, 0);
    },
  });
  await store.create(job);
  const dispatcher = app.get(QuickMarkingJobDispatcher);

  await dispatcher.tick();

  expect(await store.latest(job)).toMatchObject({ state: 'queued', pauses: 1 });

  await dispatcher.tick();

  expect(await store.latest(job)).toMatchObject({
    state: 'succeeded',
    counts: { updated: 4 },
    entries: 2,
  });
});

test('a queue build follows each succeeded source job, also when a build runs at that time', async () => {
  const store = app.get(QuickMarkingJobStore);
  const source = QuickMarkingJobKind.Shikimori;
  const job = QuickMarkingJobKind.QueueBuild;
  let builds = 0;

  /** Adds a succeeded job. SQL sets the time, because the session time zone can change a Prisma date. */
  const succeed = (kind: QuickMarkingJobKind) => auth.database.$executeRaw`
    INSERT INTO "QuickMarkingJob" ("id", "job", "state", "finishedAt")
    VALUES (${randomUUID()}::uuid, ${kind}, ${QuickMarkingJobState.Succeeded},
      now() + interval '1 millisecond')`;

  app.get<QuickMarkingJobRunner[]>(QUICK_MARKING_JOB_RUNNERS).push({
    job,
    after: [source, QuickMarkingJobKind.TmdbDetails],
    run: async () => {
      builds += 1;

      // The Shikimori job succeeds after this build read the catalog.
      if (builds === 1) await succeed(source);
    },
  });
  const dispatcher = app.get(QuickMarkingJobDispatcher);

  await auth.database.quickMarkingJob.create({
    data: { id: randomUUID(), job: source, state: QuickMarkingJobState.Cancelled },
  });
  await dispatcher.tick();

  expect(builds).toBe(0);

  await store.create(job);
  await dispatcher.tick();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await dispatcher.tick();
  await dispatcher.tick();

  expect(builds).toBe(2);

  await succeed(QuickMarkingJobKind.TmdbDetails);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await dispatcher.tick();
  await dispatcher.tick();

  expect(builds).toBe(3);
  expect(await store.latest(job)).toMatchObject({ state: 'succeeded' });
});
