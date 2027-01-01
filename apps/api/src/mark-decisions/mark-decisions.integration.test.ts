import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ApiErrorCode,
  Category,
  Granularity,
  MARK_DECISION_MAX_PER_OWNER,
  MARK_DECISION_MAX_WRITE,
  MarkDecisionKind,
  MarkDecisionRejection,
  MarkSubjectKind,
  Status,
  emptySnapshot,
  type ApiError,
  type MarkDecisionList,
  type MarkDecisionWrite,
  type MarkDecisionWriteResponse,
  type ServerEntry,
} from '@filecab/contracts';
import { validateEnvironment } from '../config/environment';
import { createApiApplication } from '../http/application';
import { AuthService } from '../auth/auth.service';
import {
  AuthClient,
  credentialHash,
  randomCredential,
  verifierChallenge,
} from '../auth/credentials';

const WEBSITE_ORIGIN = 'http://127.0.0.1:5173';

const prefix = `mark-decisions-${randomUUID()}`;
const secret = Buffer.alloc(32, 31).toString('base64');
const environment = validateEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  WEBSITE_ORIGINS: WEBSITE_ORIGIN,
  EXTENSION_ORIGINS: `chrome-extension://${'a'.repeat(32)}`,
  GOOGLE_ENABLED: 'true',
  GOOGLE_CLIENT_ID: 'fixture-client',
  GOOGLE_CLIENT_SECRET: 'fixture-secret',
  GOOGLE_CALLBACK_URL: 'http://127.0.0.1:3001/api/v1/auth/google/callback',
  SESSION_SECRET: secret,
  PROVIDER_ENCRYPTION_KEY: Buffer.alloc(32, 32).toString('base64'),
  KINOPOISK_ENABLED: 'false',
  SMOTRET_ENABLED: 'false',
  SHIKIMORI_ENABLED: 'false',
});

const stateHashes: string[] = [];

const catalogIds: string[] = [];

const franchise = `shikimori:${prefix}`;

const EARLY = '2026-12-01T10:00:00.000Z';

const LATER = '2026-12-02T10:00:00.000Z';

let app: NestExpressApplication;
let auth: AuthService;
let base: string;

/** An account of a test and the credential headers of its requests. */
interface TestOwner {
  ownerId: string;
  headers: Record<string, string>;
}

/** Signs in on the website through the service and returns the session cookie headers. */
async function login(subject: string): Promise<TestOwner> {
  const started = await auth.start(AuthClient.Website, `${WEBSITE_ORIGIN}/`);
  const state = new URL(started.url).searchParams.get('state')!;
  stateHashes.push(credentialHash(state, secret));
  const { tokens } = await auth.callback(state, started.binding, `${prefix}-${subject}`);

  return {
    ownerId: tokens!.ownerId,
    headers: {
      Cookie: `filecab-access=${tokens!.accessToken}; filecab-session=${tokens!.refreshToken}`,
      Origin: WEBSITE_ORIGIN,
      'X-Filecab-Request': '1',
    },
  };
}

/** Authenticates an extension account through the persisted login and exchange. */
async function extensionLogin(subject: string): Promise<TestOwner> {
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
  const tokens = await auth.exchange(
    new URL(returned.returnTo).searchParams.get('code')!,
    attempt,
    verifier,
  );

  return { ownerId: tokens.ownerId, headers: { Authorization: `Bearer ${tokens.accessToken}` } };
}

beforeAll(async () => {
  app = await createApiApplication(environment, {
    diagnostic: () => {},
    google: {
      authorizationUrl: (state) => `https://accounts.google.com/?state=${state}`,
      exchange: async (code) => ({ subject: code, email: null }),
    },
  });
  await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/api/v1`;
  auth = app.get(AuthService);
});

afterAll(async () => {
  if (auth) {
    await auth.database.user.deleteMany({ where: { googleSubject: { startsWith: prefix } } });
    await auth.database.catalogItem.deleteMany({ where: { id: { in: catalogIds } } });
    await auth.database.loginAttempt.deleteMany({ where: { stateHash: { in: stateHashes } } });
  }

  await app?.close();
});

/** Sends a request with the bearer credential of an owner, or without one. */
function request(
  path: string,
  owner: TestOwner | null,
  method = 'GET',
  body?: unknown,
  headers: Record<string, string> = {},
) {
  return fetch(base + path, {
    method,
    headers: {
      ...owner?.headers,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** Writes decisions and returns the response body. */
async function write(
  owner: TestOwner,
  decisions: MarkDecisionWrite[],
): Promise<MarkDecisionWriteResponse> {
  const response = await request('/library/mark-decisions', owner, 'POST', { decisions });
  expect(response.status).toBe(200);

  return (await response.json()) as MarkDecisionWriteResponse;
}

/** Reads the current decisions of an owner. */
async function list(owner: TestOwner): Promise<MarkDecisionList['decisions']> {
  const response = await request('/library/mark-decisions', owner);
  expect(response.status).toBe(200);

  return ((await response.json()) as MarkDecisionList).decisions;
}

/** Builds a title decision write. */
function title(
  subjectId: string,
  decision: MarkDecisionKind | null = MarkDecisionKind.Skipped,
  updatedAt = EARLY,
): MarkDecisionWrite {
  return { subjectKind: MarkSubjectKind.Title, subjectId, decision, updatedAt };
}

/** Builds a title decision without its time, for comparison with server results. */
function subject(subjectId: string, decision: MarkDecisionKind | null) {
  return { subjectKind: MarkSubjectKind.Title, subjectId, decision };
}

/** Drops the server times of decisions. */
function subjects(decisions: MarkDecisionWrite[]) {
  return decisions.map(({ subjectKind, subjectId, decision }) => ({
    subjectKind,
    subjectId,
    decision,
  }));
}

/** Creates an anime catalog item, a member of the fixture franchise. */
async function animeItem(): Promise<string> {
  const id = randomUUID();
  catalogIds.push(id);
  await auth.database.catalogItem.create({
    data: {
      id,
      category: Category.Anime,
      granularity: Granularity.Series,
      snapshot: emptySnapshot() as object,
      franchise,
    },
  });

  return id;
}

/** Adds a library entry of a catalog item through the library route. */
async function addEntry(owner: TestOwner, catalogId: string): Promise<ServerEntry> {
  const response = await request('/library/entries', owner, 'POST', {
    category: Category.Anime,
    catalogId,
    status: Status.Planned,
  });
  expect(response.status).toBe(201);

  return (await response.json()) as ServerEntry;
}

test('the decision routes need a signed-in owner and respect the owner precondition', async () => {
  const owner = await login('auth');
  const body = { decisions: [title(randomUUID())] };

  expect((await request('/library/mark-decisions', null)).status).toBe(401);
  expect((await request('/library/mark-decisions', null, 'POST', body)).status).toBe(401);

  const mismatch = await request('/library/mark-decisions', owner, 'POST', body, {
    'X-Filecab-Owner': randomUUID(),
  });

  expect(mismatch.status).toBe(409);

  const extension = await extensionLogin('auth-extension');

  for (const response of [
    await request('/library/mark-decisions', extension),
    await request('/library/mark-decisions', extension, 'POST', body),
  ]) {
    expect(response.status).toBe(401);
    expect(((await response.json()) as ApiError).code).toBe(ApiErrorCode.Unauthorized);
  }

  expect(await list(owner)).toEqual([]);
  expect(await auth.database.markDecision.count({ where: { ownerId: extension.ownerId } })).toBe(0);
});

test('a write has at most 500 distinct, well-formed keys', async () => {
  const owner = await login('limits');
  const many = Array.from({ length: MARK_DECISION_MAX_WRITE + 1 }, () => title(randomUUID()));
  const tooMany = await request('/library/mark-decisions', owner, 'POST', { decisions: many });

  expect(tooMany.status).toBe(400);

  const id = randomUUID();

  for (const decisions of [
    [title(id), title(id.toUpperCase(), MarkDecisionKind.Unsure)],
    [title('not-a-uuid')],
    [{ ...title(randomUUID()), subjectKind: MarkSubjectKind.Franchise }],
    [{ ...title(randomUUID()), updatedAt: '2026-12-01' }],
    [{ ...title(randomUUID()), decision: 'watched' }],
  ]) {
    const response = await request('/library/mark-decisions', owner, 'POST', { decisions });
    expect(response.status).toBe(400);
    expect(((await response.json()) as ApiError).code).toBe(ApiErrorCode.ValidationError);
  }

  expect(await list(owner)).toEqual([]);

  const result = await write(owner, many.slice(0, MARK_DECISION_MAX_WRITE));

  expect(result.accepted).toHaveLength(MARK_DECISION_MAX_WRITE);
  expect(await list(owner)).toHaveLength(MARK_DECISION_MAX_WRITE);
});

test('the last arrival wins with the server time, and a write of the stored value changes nothing', async () => {
  const owner = await login('arrival');
  const id = randomUUID();
  const before = Date.now();
  const first = await write(owner, [
    title(id.toUpperCase(), MarkDecisionKind.Skipped, '2999-01-01T00:00:00.000Z'),
  ]);

  expect(subjects(first.accepted)).toEqual([subject(id, MarkDecisionKind.Skipped)]);
  expect(Date.parse(first.accepted[0]!.updatedAt)).toBeGreaterThanOrEqual(before);
  expect(Date.parse(first.accepted[0]!.updatedAt)).toBeLessThanOrEqual(Date.now());

  const stored = await auth.database.markDecision.findFirstOrThrow({
    where: { ownerId: owner.ownerId },
  });
  const retry = await write(owner, [title(id, MarkDecisionKind.Skipped, LATER)]);

  expect(retry).toEqual({ schemaVersion: 1, accepted: first.accepted, rejected: [] });
  expect(
    await auth.database.markDecision.findFirstOrThrow({ where: { ownerId: owner.ownerId } }),
  ).toEqual(stored);

  // An older device time does not matter: the clear arrives last, so it wins.
  expect(subjects((await write(owner, [title(id, null, EARLY)])).accepted)).toEqual([
    subject(id, null),
  ]);
  expect(await list(owner)).toEqual([]);
  expect(
    await auth.database.markDecision.count({ where: { ownerId: owner.ownerId, decision: null } }),
  ).toBe(1);

  await write(owner, [title(id, MarkDecisionKind.Unsure, EARLY)]);

  expect(subjects(await list(owner))).toEqual([subject(id, MarkDecisionKind.Unsure)]);
});

test('a decision that conflicts with an active entry is rejected, and a library write clears conflicting decisions', async () => {
  const owner = await login('disjoint');
  const [member, sibling] = [await animeItem(), await animeItem()];
  const group = { subjectKind: MarkSubjectKind.Franchise, subjectId: franchise };

  await write(owner, [
    title(member),
    title(sibling, MarkDecisionKind.Unsure),
    { ...group, decision: MarkDecisionKind.Skipped, updatedAt: EARLY },
  ]);
  const entry = await addEntry(owner, member);

  expect(subjects(await list(owner))).toEqual([subject(sibling, MarkDecisionKind.Unsure)]);

  const offline = await write(owner, [
    title(member, MarkDecisionKind.Skipped, '2999-01-01T00:00:00.000Z'),
    { ...group, decision: MarkDecisionKind.Unsure, updatedAt: EARLY },
  ]);

  expect(offline.accepted).toEqual([]);
  expect(offline.rejected.map((rejection) => rejection.reason)).toEqual([
    MarkDecisionRejection.ActiveEntry,
    MarkDecisionRejection.ActiveEntry,
  ]);
  expect(
    (await write(owner, [{ ...group, decision: null, updatedAt: EARLY }])).accepted,
  ).toHaveLength(1);

  const deleted = await request(`/library/entries/${entry.entryId}`, owner, 'DELETE', {
    expectedVersion: entry.serverVersion,
  });

  expect(deleted.status).toBe(200);
  expect(subjects(await list(owner))).toEqual([subject(sibling, MarkDecisionKind.Unsure)]);

  const reopened = await write(owner, [title(member)]);

  expect(subjects(reopened.accepted)).toEqual([subject(member, MarkDecisionKind.Skipped)]);
});

test('a library write with an uppercase catalog ID clears the decision of the title', async () => {
  const owner = await login('uppercase');
  const member = await animeItem();

  await write(owner, [title(member)]);
  await addEntry(owner, member.toUpperCase());

  expect(await list(owner)).toEqual([]);
});

test('concurrent library and decision writes of one title never leave both outcomes', async () => {
  const owner = await login('race');
  const members = await Promise.all(Array.from({ length: 8 }, () => animeItem()));

  await Promise.all(
    members.flatMap((member) => [
      addEntry(owner, member),
      write(owner, [title(member, MarkDecisionKind.Skipped, '2999-01-01T00:00:00.000Z')]),
    ]),
  );

  const decided = new Set((await list(owner)).map((decision) => decision.subjectId));

  expect(members.filter((member) => decided.has(member))).toEqual([]);
});

test('an owner keeps at most 20,000 decisions, and a write over the limit changes nothing', async () => {
  const owner = await login('limit');
  const kept = Array.from({ length: MARK_DECISION_MAX_PER_OWNER - 1 }, () => randomUUID());
  await auth.database.markDecision.createMany({
    data: kept.map((subjectId) => ({
      ownerId: owner.ownerId,
      subjectKind: MarkSubjectKind.Title,
      subjectId,
      decision: MarkDecisionKind.Skipped,
      updatedAt: new Date(EARLY),
    })),
  });
  await auth.database.markDecision.createMany({
    data: Array.from({ length: 10 }, () => ({
      ownerId: owner.ownerId,
      subjectKind: MarkSubjectKind.Title,
      subjectId: randomUUID(),
      decision: null,
      updatedAt: new Date(EARLY),
    })),
  });
  const [first, second] = [randomUUID(), randomUUID()];
  const over = await request('/library/mark-decisions', owner, 'POST', {
    decisions: [title(first), title(second)],
  });

  expect(over.status).toBe(409);
  expect(((await over.json()) as ApiError).code).toBe(ApiErrorCode.MarkDecisionLimit);
  expect(
    await auth.database.markDecision.count({
      where: { ownerId: owner.ownerId, subjectId: { in: [first, second] } },
    }),
  ).toBe(0);

  // The tombstones do not count: the owner reaches exactly the limit.
  expect((await write(owner, [title(first)])).accepted).toHaveLength(1);

  const swapped = await write(owner, [title(kept[0]!, null), title(second)]);

  expect(swapped.accepted).toHaveLength(2);
  expect(await list(owner)).toHaveLength(MARK_DECISION_MAX_PER_OWNER);
});

test('decisions and entries of one owner do not affect another owner', async () => {
  const [owner, other] = [await login('owner'), await login('other')];
  const member = await animeItem();
  const id = randomUUID();

  await write(owner, [title(id, MarkDecisionKind.Unsure)]);
  await addEntry(owner, member);
  const mine = await list(owner);

  expect(await list(other)).toEqual([]);
  expect((await write(other, [title(id), title(member)])).accepted).toHaveLength(2);
  expect(await list(owner)).toEqual(mine);

  await addEntry(other, member);

  expect(await list(owner)).toEqual(mine);
  expect(subjects(mine)).toEqual([subject(id, MarkDecisionKind.Unsure)]);
});

test('account deletion removes the decisions and the queue positions', async () => {
  const owner = await login('deleted');
  await write(owner, [title(randomUUID()), title(randomUUID(), null)]);
  await auth.database.markQueuePosition.create({
    data: { ownerId: owner.ownerId, filterKey: 'films:all:-:-' },
  });

  expect((await request('/account', owner, 'DELETE')).status).toBe(204);
  expect(await auth.database.markDecision.count({ where: { ownerId: owner.ownerId } })).toBe(0);
  expect(await auth.database.markQueuePosition.count({ where: { ownerId: owner.ownerId } })).toBe(
    0,
  );
});
