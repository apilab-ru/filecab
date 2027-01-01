import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  Category,
  Granularity,
  MarkDecisionKind,
  MarkPeriodPreset,
  MarkSubjectKind,
  QuickMarkingJobKind,
  QuickMarkingJobState,
  ReleaseState,
  Status,
  type IncompleteFranchiseList,
  type MarkSession,
  type MarkSessionRequest,
  type ServerEntry,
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

const prefix = `mark-sessions-${randomUUID()}`;
const secret = Buffer.alloc(32, 46).toString('base64');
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
const website = 'http://127.0.0.1:5173';
const naruto = `shikimori:${prefix}-naruto`;
const bleach = `shikimori:${prefix}-bleach`;
const matrix = `tmdb-collection:${prefix}-matrix`;
const future = `tmdb-collection:${prefix}-future`;
const ids = {
  matrix: randomUUID(),
  brother: randomUUID(),
  psycho: randomUUID(),
  inception: randomUUID(),
  reloaded: randomUUID(),
  sequel: randomUUID(),
  narutoSeries: randomUUID(),
  narutoMovie: randomUUID(),
  boruto: randomUUID(),
  bleachSeries: randomUUID(),
  bleachMovie: randomUUID(),
  deathNote: randomUUID(),
  house: randomUUID(),
};
/** The TV queue has more items than two sessions. */
const tvIds = Array.from({ length: 90 }, () => randomUUID());
const buildId = randomUUID();

let app: NestExpressApplication;
let auth: AuthService;
let base: string;
let owner: Account;
let other: Account;
let extension: SessionTokens;

/** A signed-in website account: its request headers and its owner ID. */
interface Account {
  headers: Record<string, string>;
  ownerId: string;
}

/** Signs in on the website through the service and returns the cookie and CSRF headers. */
async function websiteLogin(subject: string): Promise<Account> {
  const started = await auth.start(AuthClient.Website, `${website}/`);
  const state = new URL(started.url).searchParams.get('state')!;
  stateHashes.push(credentialHash(state, secret));
  const { tokens } = await auth.callback(state, started.binding, `${prefix}-${subject}`);

  return {
    headers: {
      Cookie: `filecab-access=${tokens!.accessToken}; filecab-session=${tokens!.refreshToken}`,
      Origin: website,
      'X-Filecab-Request': '1',
    },
    ownerId: tokens!.ownerId,
  };
}

/** Authenticates an extension account through the real login and exchange boundary. */
async function extensionLogin(subject: string): Promise<SessionTokens> {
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

/** Sends a library request of a website account, of an extension token, or of a guest. */
function call(
  path: string,
  account: Account | SessionTokens | null,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  let credentials: Record<string, string> = {};

  if (account && 'headers' in account) credentials = account.headers;
  else if (account) credentials = { Authorization: `Bearer ${account.accessToken}` };

  return fetch(`${base}/api/v1/library/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...credentials,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Starts a session with the filters and returns it. */
async function session(
  filters: Partial<MarkSessionRequest>,
  account: Account = owner,
): Promise<MarkSession> {
  const response = await call('mark-sessions', account, {
    category: Category.Films,
    period: 'all',
    genre: null,
    country: null,
    ...filters,
  });

  expect(response.status).toBe(200);

  return (await response.json()) as MarkSession;
}

/** Returns the subject IDs of the session items, in order. */
function subjects(result: MarkSession): string[] {
  return result.items.map((item) => item.subjectId);
}

/** Adds a library entry of a catalog item through the library route. */
async function addEntry(
  catalogId: string,
  category: Category,
  status: Status,
  account: Account = owner,
): Promise<string> {
  const response = await call('entries', account, { category, catalogId, status });

  expect(response.status).toBe(201);

  return ((await response.json()) as ServerEntry).entryId;
}

/** Stores a private decision of the owner. */
async function decide(
  subjectKind: MarkSubjectKind,
  subjectId: string,
  decision: MarkDecisionKind,
  account: Account = owner,
): Promise<void> {
  await auth.database.markDecision.create({
    data: {
      ownerId: account.ownerId,
      subjectKind,
      subjectId,
      decision,
      updatedAt: new Date(),
    },
  });
}

/** Builds a snapshot that the library accepts. */
function snapshot(title: string, year: number | null): Prisma.InputJsonValue {
  return {
    titles: { en: title },
    descriptions: {},
    descriptionSources: null,
    posterUrl: null,
    posterUrlRu: null,
    year,
    genres: [],
    format: null,
    episodeCount: null,
    availableEpisodeCount: null,
    providerRatings: [],
    references: [],
  };
}

/** Builds a catalog item. */
function item(
  id: string,
  category: Category,
  year: number | null,
  fields: Partial<Prisma.CatalogItemCreateManyInput> = {},
): Prisma.CatalogItemCreateManyInput {
  return {
    id,
    category,
    granularity: category === Category.Films ? Granularity.Film : Granularity.Series,
    snapshot: snapshot(id, year),
    year,
    ...fields,
  };
}

/** Builds a queue row of the fixture build. */
function tile(
  category: Category,
  rank: number,
  catalogId: string,
  fields: Partial<Prisma.MarkQueueItemCreateManyInput> = {},
): Prisma.MarkQueueItemCreateManyInput {
  return {
    buildId,
    category,
    rank,
    subjectKind: MarkSubjectKind.Title,
    subjectId: catalogId,
    catalogId,
    year: 2005,
    viewers: 1_000 - rank,
    ...fields,
  };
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
  owner = await websiteLogin('owner');
  other = await websiteLogin('other');
  extension = await extensionLogin('extension');
  await auth.database.catalogItem.createMany({
    data: [
      item(ids.matrix, Category.Films, 1999, {
        franchise: matrix,
        releaseDate: new Date('1999-03-31'),
      }),
      item(ids.brother, Category.Films, 1997, { franchise: future }),
      item(ids.psycho, Category.Films, 1960),
      item(ids.inception, Category.Films, 2010),
      item(ids.reloaded, Category.Films, 2003, {
        franchise: matrix,
        releaseDate: new Date('2003-05-15'),
      }),
      item(ids.sequel, Category.Films, 2999, {
        franchise: future,
        releaseDate: new Date('2999-01-01'),
      }),
      item(ids.narutoSeries, Category.Anime, 2002, {
        franchise: naruto,
        shikimoriKind: 'tv',
        genreKeys: ['comedy'],
        releaseState: ReleaseState.Complete,
      }),
      item(ids.narutoMovie, Category.Anime, 2004, {
        franchise: naruto,
        shikimoriKind: 'movie',
        genreKeys: ['action'],
        releaseState: ReleaseState.Complete,
      }),
      item(ids.boruto, Category.Anime, 2999, {
        franchise: naruto,
        shikimoriKind: 'tv',
        genreKeys: ['romance'],
        releaseState: ReleaseState.Announced,
      }),
      item(ids.bleachSeries, Category.Anime, 2004, { franchise: bleach, shikimoriKind: 'tv' }),
      item(ids.bleachMovie, Category.Anime, 2006, { franchise: bleach, shikimoriKind: 'movie' }),
      item(ids.deathNote, Category.Anime, 2006, { shikimoriKind: 'tv' }),
      item(ids.house, Category.Tv, 2004),
    ],
  });
});

beforeEach(async () => {
  await auth.database.markQueueItem.deleteMany();
  await auth.database.quickMarkingJob.deleteMany();
  await auth.database.markQueuePosition.deleteMany({
    where: { ownerId: { in: [owner.ownerId, other.ownerId] } },
  });
  await auth.database.markDecision.deleteMany({
    where: { ownerId: { in: [owner.ownerId, other.ownerId] } },
  });
  await auth.database.libraryEntry.deleteMany({
    where: { ownerId: { in: [owner.ownerId, other.ownerId] } },
  });
  await auth.database.quickMarkingJob.create({
    data: {
      id: buildId,
      job: QuickMarkingJobKind.QueueBuild,
      state: QuickMarkingJobState.Succeeded,
      finishedAt: new Date(),
    },
  });
  await auth.database.markQueueItem.createMany({
    data: [
      tile(Category.Films, 1, ids.matrix, {
        year: 1999,
        genreKeys: ['drama'],
        productionCountries: ['US'],
      }),
      tile(Category.Films, 2, ids.brother, {
        year: 1997,
        genreKeys: ['comedy'],
        productionCountries: ['RU'],
      }),
      tile(Category.Films, 3, ids.psycho, { year: 1960, genreKeys: ['drama'] }),
      tile(Category.Films, 4, ids.inception, { year: 2010, productionCountries: ['US'] }),
      tile(Category.Films, 5, ids.reloaded, {
        year: 2003,
        genreKeys: ['drama'],
        productionCountries: ['US'],
        predecessorIds: [ids.matrix],
      }),
      tile(Category.Anime, 1, ids.narutoSeries, {
        subjectKind: MarkSubjectKind.Franchise,
        subjectId: naruto,
        memberIds: [ids.narutoSeries, ids.narutoMovie, ids.boruto],
        year: 2002,
        genreKeys: ['comedy', 'action', 'romance'],
        releaseState: ReleaseState.Complete,
      }),
      tile(Category.Anime, 2, ids.bleachSeries, {
        subjectKind: MarkSubjectKind.Franchise,
        subjectId: bleach,
        memberIds: [ids.bleachSeries, ids.bleachMovie],
        year: 2004,
      }),
      tile(Category.Anime, 3, ids.deathNote, { year: 2006 }),
      // The last TV series has a predecessor, so the adaptive order would move it ahead.
      ...tvIds.map((id, index) =>
        tile(Category.Tv, index + 1, id, index === 89 ? { predecessorIds: [ids.house] } : {}),
      ),
    ],
  });
});

afterAll(async () => {
  if (auth) {
    await auth.database.markQueueItem.deleteMany();
    await auth.database.quickMarkingJob.deleteMany();
    await auth.database.user.deleteMany({ where: { googleSubject: { startsWith: prefix } } });
    await auth.database.catalogItem.deleteMany({ where: { id: { in: Object.values(ids) } } });
    await auth.database.loginAttempt.deleteMany({ where: { stateHash: { in: stateHashes } } });
  }

  await app?.close();
});

test('the session routes need a sign-in, valid filters and the signed-in owner', async () => {
  const filters = { category: Category.Films, period: 'all', genre: null, country: null };

  expect((await call('mark-sessions', null, filters)).status).toBe(401);
  expect((await call('incomplete-franchises', null)).status).toBe(401);
  // Only the website session can mark.
  expect((await call('mark-sessions', extension, filters)).status).toBe(401);
  expect((await call('incomplete-franchises', extension)).status).toBe(401);
  expect((await call('mark-sessions', owner, { ...filters, period: '1960s' })).status).toBe(400);
  expect((await call('mark-sessions', owner, { ...filters, genre: undefined })).status).toBe(400);
  expect((await call('mark-sessions', owner, { ...filters, country: 'usa' })).status).toBe(400);
  expect(
    (await call('mark-sessions', owner, { ...filters, category: Category.Anime, country: 'JP' }))
      .status,
  ).toBe(400);
  expect(
    (await call('mark-sessions', owner, filters, { 'X-Filecab-Owner': other.ownerId })).status,
  ).toBe(409);
});

test('the period, genre and country filters select the matching titles', async () => {
  expect(new Set(subjects(await session({ period: '1990s' })))).toEqual(
    new Set([ids.matrix, ids.brother]),
  );
  expect(subjects(await session({ period: '1997' }))).toEqual([ids.brother]);
  expect(subjects(await session({ period: MarkPeriodPreset.Earlier }))).toEqual([ids.psycho]);
  expect(new Set(subjects(await session({ genre: 'drama' })))).toEqual(
    new Set([ids.matrix, ids.psycho, ids.reloaded]),
  );
  expect(new Set(subjects(await session({ genre: 'drama', country: 'US' })))).toEqual(
    new Set([ids.matrix, ids.reloaded]),
  );
  expect(await session({ genre: 'comedy', country: 'US' })).toEqual({
    schemaVersion: 1,
    items: [],
    exhausted: true,
  });
});

test('a session leaves out library entries and decisions of the owner only', async () => {
  await addEntry(ids.matrix, Category.Films, Status.Planned);
  await decide(MarkSubjectKind.Title, ids.brother, MarkDecisionKind.Skipped);
  await decide(MarkSubjectKind.Title, ids.inception, MarkDecisionKind.Unsure);

  expect(new Set(subjects(await session({})))).toEqual(new Set([ids.psycho, ids.reloaded]));
  expect(new Set(subjects(await session({}, other)))).toEqual(
    new Set([ids.matrix, ids.brother, ids.psycho, ids.inception, ids.reloaded]),
  );
});

test('a franchise gives its members with eligibility and leaves the session when handled', async () => {
  await decide(MarkSubjectKind.Title, ids.narutoMovie, MarkDecisionKind.Skipped);
  const anime = await session({ category: Category.Anime });
  const group = anime.items.find((entry) => entry.subjectId === naruto);

  expect(group).toEqual({
    key: `franchise:${naruto}`,
    subjectKind: MarkSubjectKind.Franchise,
    subjectId: naruto,
    catalogId: ids.narutoSeries,
    members: [
      { catalogId: ids.narutoSeries, releaseState: 'complete', year: 2002, eligible: true },
      // A decision on one member does not hide the group.
      { catalogId: ids.narutoMovie, releaseState: 'complete', year: 2004, eligible: false },
      { catalogId: ids.boruto, releaseState: 'announced', year: 2999, eligible: false },
    ],
    releaseState: 'complete',
    year: 2002,
  });
  // Only the announced member has this genre.
  expect(subjects(await session({ category: Category.Anime, genre: 'romance' }))).toEqual([]);
  // A released member with a decision still gives the genre of the group.
  expect(subjects(await session({ category: Category.Anime, genre: 'action' }))).toEqual([naruto]);

  await addEntry(ids.bleachMovie, Category.Anime, Status.Complete);
  await decide(MarkSubjectKind.Franchise, naruto, MarkDecisionKind.Unsure);

  expect(subjects(await session({ category: Category.Anime, period: '2000s' }))).toEqual([
    ids.deathNote,
  ]);
});

test('a decision or a library entry of a franchise also leaves out its only title', async () => {
  await auth.database.markQueueItem.updateMany({
    where: { buildId, subjectId: bleach },
    data: { subjectKind: MarkSubjectKind.Title, subjectId: ids.bleachSeries, memberIds: [] },
  });
  await decide(MarkSubjectKind.Franchise, bleach, MarkDecisionKind.Skipped);

  expect(new Set(subjects(await session({ category: Category.Anime })))).toEqual(
    new Set([naruto, ids.deathNote]),
  );
  expect(subjects(await session({ category: Category.Anime }, other))).toContain(ids.bleachSeries);

  await addEntry(ids.bleachMovie, Category.Anime, Status.Complete, other);

  expect(subjects(await session({ category: Category.Anime }, other))).not.toContain(
    ids.bleachSeries,
  );
});

test('sessions continue at the queue position of each filter combination and wrap once', async () => {
  expect(subjects(await session({ category: Category.Tv }))).toEqual(tvIds.slice(0, 40));
  expect(subjects(await session({ category: Category.Tv }))).toEqual(tvIds.slice(40, 80));

  const wrapped = await session({ category: Category.Tv });

  expect(subjects(wrapped)).toEqual([...tvIds.slice(80), ...tvIds.slice(0, 30)]);
  expect(wrapped.exhausted).toBe(false);
  // Another filter combination and another owner start at the first item.
  expect(subjects(await session({ category: Category.Tv, period: '2000s' }))).toEqual(
    tvIds.slice(0, 40),
  );
  expect(subjects(await session({ category: Category.Tv }, other))).toEqual(tvIds.slice(0, 40));

  for (const id of tvIds.slice(0, 60))
    await decide(MarkSubjectKind.Title, id, MarkDecisionKind.Skipped);

  const last = await session({ category: Category.Tv });

  expect(subjects(last)).toEqual(tvIds.slice(60));
  expect(last.exhausted).toBe(true);
});

test('two parallel sessions of the same filters get different items', async () => {
  const [first, second] = await Promise.all([
    session({ category: Category.Tv }),
    session({ category: Category.Tv }),
  ]);
  const taken = [...subjects(first), ...subjects(second)];

  expect(new Set(taken)).toEqual(new Set(tvIds.slice(0, 80)));
  expect(taken).toHaveLength(80);
});

test('TV series keep the base order, and films move a sequel of a watched title ahead', async () => {
  await addEntry(ids.house, Category.Tv, Status.Complete);
  await addEntry(ids.matrix, Category.Films, Status.Complete);

  expect(subjects(await session({ category: Category.Tv }))).toEqual(tvIds.slice(0, 40));
  expect(subjects(await session({})).slice(0, 2)).toEqual([ids.brother, ids.reloaded]);
});

test('a session finds the stored item after a new queue build', async () => {
  await session({ category: Category.Tv });
  const rebuilt = randomUUID();
  await auth.database.quickMarkingJob.create({
    data: {
      id: rebuilt,
      job: QuickMarkingJobKind.QueueBuild,
      state: QuickMarkingJobState.Succeeded,
      finishedAt: new Date(Date.now() + 1_000),
    },
  });
  // The new build moves the last item of the first session to the front.
  const reordered = [tvIds[39]!, ...tvIds.filter((id) => id !== tvIds[39])];
  await auth.database.markQueueItem.createMany({
    data: reordered.map((id, index) => ({ ...tile(Category.Tv, index + 1, id), buildId: rebuilt })),
  });

  expect(subjects(await session({ category: Category.Tv })).slice(0, 2)).toEqual([
    tvIds[0],
    tvIds[1],
  ]);
});

test('incomplete franchises list handled anime franchises and film collections only', async () => {
  const bleachEntry = await addEntry(ids.bleachSeries, Category.Anime, Status.Complete);
  const matrixEntry = await addEntry(ids.matrix, Category.Films, Status.Complete);
  // The other film of this collection is not out yet.
  await addEntry(ids.brother, Category.Films, Status.Complete);
  await addEntry(ids.narutoSeries, Category.Anime, Status.Complete, other);
  await addEntry(ids.narutoMovie, Category.Anime, Status.Complete, other);
  const response = await call('incomplete-franchises', owner);

  expect(response.status).toBe(200);
  expect((await response.json()) as IncompleteFranchiseList).toEqual({
    schemaVersion: 1,
    franchises: [
      {
        category: Category.Anime,
        franchise: bleach,
        memberIds: [ids.bleachSeries, ids.bleachMovie],
        entryIds: [bleachEntry],
      },
      {
        category: Category.Films,
        franchise: matrix,
        memberIds: [ids.matrix, ids.reloaded],
        entryIds: [matrixEntry],
      },
    ],
  });
  // Naruto has no released member missing for the other owner.
  expect(
    ((await (await call('incomplete-franchises', other)).json()) as IncompleteFranchiseList)
      .franchises,
  ).toEqual([]);
});
