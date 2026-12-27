import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiErrorCode, GenreConflictAction, GenreMappingAction, Locale } from '@filecab/contracts';
import { validateEnvironment } from '../config/environment';
import { ApiException } from '../http/api-error';
import { createApiApplication } from '../http/application';
import { AuthService, type SessionTokens } from '../auth/auth.service';
import {
  AuthClient,
  credentialHash,
  randomCredential,
  verifierChallenge,
} from '../auth/credentials';
import { CatalogGenreService, type CatalogGenreAdapter } from './catalog-genre.service';
import { TmdbGenreAdapter } from './tmdb-genre.adapter';
import { TmdbClient } from './tmdb.client';

const run = randomUUID();
const namespace = `fixture-${run}`;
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
const fetchGenres = vi.fn<CatalogGenreAdapter['fetchGenres']>();

let app: NestExpressApplication;
let auth: AuthService;
let service: CatalogGenreService;
let base: string;
let plain: SessionTokens;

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
  const returned = await auth.callback(state, started.binding, `${namespace}-${subject}`);

  return auth.exchange(new URL(returned.returnTo).searchParams.get('code')!, attempt, verifier);
}

/** Creates an internal genre that only this test run uses. */
function genre(): Promise<{ id: string; key: string }> {
  return auth.database.genre.create({
    data: { id: randomUUID(), key: `${namespace}:${randomUUID()}`, labels: {} },
  });
}

/** Stores an unverified mapping of a provider genre to a genre. */
async function mapping(genreId: string, externalId: string = randomUUID()): Promise<string> {
  const provenance = { source: namespace, retrievedAt: new Date().toISOString(), verified: false };
  await auth.database.genreMapping.create({
    data: { namespace, externalId, genreId, provenance },
  });

  return externalId;
}

/** Stores an open conflict of one provider genre. */
async function conflict(
  externalId: string,
  proposedKey: string,
  reason: 'target-missing' | 'mapping-change' = 'mapping-change',
): Promise<string> {
  const provenance = { source: namespace, retrievedAt: new Date().toISOString(), verified: true };
  const { id } = await auth.database.genreMappingConflict.create({
    data: {
      id: randomUUID(),
      namespace,
      externalId,
      proposedKey,
      labels: { ru: 'Драма' },
      provenance,
      reason,
    },
  });

  return id;
}

/** Reads the genre key that a provider genre maps to. */
async function mappedKey(externalId: string): Promise<string | undefined> {
  const stored = await auth.database.genreMapping.findUnique({
    where: { namespace_externalId: { namespace, externalId } },
    include: { genre: true },
  });

  return stored?.genre.key;
}

/** Counts the conflicts of a provider genre that still need review. */
function openConflicts(externalId: string): Promise<number> {
  return auth.database.genreMappingConflict.count({
    where: { namespace, externalId, reviewedAt: null },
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
    catalogModules: { import: { pollMs: null }, enrichment: { pollMs: null } },
  });
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
  auth = app.get(AuthService);
  plain = await login('plain');
  service = new CatalogGenreService(auth.database, environment.catalog, [
    { provider: namespace, namespace, canonicalMappings: new Map(), fetchGenres },
  ]);
});

afterAll(async () => {
  if (auth) {
    await auth.database.genreMappingConflict.deleteMany({ where: { namespace } });
    await auth.database.genreMapping.deleteMany({ where: { namespace } });
    await auth.database.genre.deleteMany({ where: { key: { startsWith: namespace } } });
    await auth.database.user.deleteMany({ where: { googleSubject: { startsWith: namespace } } });
    await auth.database.loginAttempt.deleteMany({ where: { stateHash: { in: stateHashes } } });
  }

  await app?.close();
});

test.each([`conflicts/${run}/resolve`, `mappings/${namespace}/1`])(
  'POST %s is closed to an account that is not an operator',
  async (path) => {
    const response = await fetch(`${base}/api/v1/catalog/admin/genres/${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${plain.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'map', genreKey: 'drama' }),
    });

    expect(response.status).toBe(403);
  },
);

test('keep-current keeps the genre and closes each open conflict of the provider genre', async () => {
  const current = await genre();
  const externalId = await mapping(current.id);
  const [first, second] = [
    await conflict(externalId, `${namespace}:a`),
    await conflict(externalId, `${namespace}:b`),
  ];
  const request = { action: GenreConflictAction.KeepCurrent };

  expect(await service.resolveConflict(first, request)).toMatchObject({
    mapping: { genreId: current.id },
    entriesStale: false,
  });
  expect(await openConflicts(externalId)).toBe(0);
  await expect(service.resolveConflict(second, request)).rejects.toMatchObject({
    httpStatus: 409,
  });
});

test('keep-current without a current genre fails and leaves the conflict open', async () => {
  const externalId = randomUUID();
  const id = await conflict(externalId, `${namespace}:absent`, 'target-missing');

  await expect(
    service.resolveConflict(id, { action: GenreConflictAction.KeepCurrent }),
  ).rejects.toMatchObject({ httpStatus: 409 });
  expect(await openConflicts(externalId)).toBe(1);
});

test('accept-proposed makes the missing target genre with both labels', async () => {
  const externalId = randomUUID();
  const key = `${namespace}:${randomUUID()}`;
  const id = await conflict(externalId, key, 'target-missing');

  expect(
    await service.resolveConflict(id, { action: GenreConflictAction.AcceptProposed }),
  ).toMatchObject({ mapping: { labels: { ru: 'Драма', en: 'Драма' } }, entriesStale: true });
  expect(await mappedKey(externalId)).toBe(key);
  expect(await openConflicts(externalId)).toBe(0);
});

test.each([GenreConflictAction.AcceptProposed, GenreConflictAction.Map])(
  '%s moves the provider genre to the selected genre',
  async (action) => {
    const [current, target] = [await genre(), await genre()];
    const externalId = await mapping(current.id);
    const id = await conflict(externalId, target.key);

    expect(await service.resolveConflict(id, { action, genreKey: target.key })).toMatchObject({
      mapping: { genreId: target.id, verified: false },
      entriesStale: true,
    });
    expect(await openConflicts(externalId)).toBe(0);
  },
);

test('refresh labels a new genre and keeps the labels of an existing one', async () => {
  const labels = { en: 'Fantasy', ru: 'Фэнтези' };
  const current = await auth.database.genre.create({
    data: { id: randomUUID(), key: `${namespace}:${randomUUID()}`, labels },
  });
  const mapped = await mapping(current.id);
  const added = randomUUID();
  const key = `provider:${namespace}:${added}`;
  fetchGenres.mockResolvedValue({
    schemaVersion: 1,
    genres: [mapped, added].map((externalId) => ({
      externalId,
      labels: [{ language: 'en', text: 'Sci-Fi & Fantasy' }],
    })),
  });

  try {
    await service.refresh(namespace, Locale.En);

    expect(await auth.database.genre.findUnique({ where: { id: current.id } })).toMatchObject({
      labels,
    });
    expect(await auth.database.genre.findUnique({ where: { key } })).toMatchObject({
      labels: { en: 'Sci-Fi & Fantasy', ru: 'Sci-Fi & Fantasy' },
    });
  } finally {
    await auth.database.genre.deleteMany({ where: { key } });
  }
});

test('verify accepts only an ID of the live provider dictionary', async () => {
  const current = await genre();
  const listed = await mapping(current.id);
  const absent = await mapping(current.id);
  fetchGenres.mockResolvedValue({
    schemaVersion: 1,
    genres: [{ externalId: listed, labels: [{ language: 'en', text: 'Drama' }] }],
  });
  const request = { action: GenreMappingAction.Verify };

  await expect(service.reviewMapping(namespace, absent, request)).rejects.toMatchObject({
    httpStatus: 409,
    code: ApiErrorCode.Conflict,
  });
  expect(await service.reviewMapping(namespace, listed, request)).toMatchObject({
    mapping: { genreId: current.id, verified: true },
    entriesStale: false,
  });
  const pending = await service.review(namespace);
  expect(pending.mappings.map((item) => item.externalId)).toContain(absent);
  expect(pending.mappings.map((item) => item.externalId)).not.toContain(listed);
  const all = await service.review(namespace, true);
  expect(all.mappings).toContainEqual(
    expect.objectContaining({ externalId: listed, verified: true }),
  );
});

test('verify of a provider without a genre dictionary needs no live check', async () => {
  const current = await genre();
  const externalId = randomUUID();
  const other = await mapping(current.id);
  const provenance = { source: namespace, retrievedAt: new Date().toISOString(), verified: false };
  const withoutAdapters = new CatalogGenreService(auth.database, environment.catalog);
  const request = { action: GenreMappingAction.Verify };
  await auth.database.genreMapping.create({
    data: { namespace: 'smotret', externalId, genreId: current.id, provenance },
  });

  try {
    expect(await withoutAdapters.reviewMapping('smotret', externalId, request)).toMatchObject({
      mapping: { verified: true, provenance: { source: namespace, review: 'operator' } },
      entriesStale: false,
    });
    await expect(withoutAdapters.reviewMapping(namespace, other, request)).rejects.toMatchObject({
      httpStatus: 503,
    });
  } finally {
    await auth.database.genreMapping.deleteMany({ where: { namespace: 'smotret', externalId } });
  }
});

test.each(['12', '26', '28'])('verify rejects the Smotret ID %s', async (externalId) => {
  const current = await genre();
  const key = { namespace_externalId: { namespace: 'smotret', externalId } };
  const provenance = { source: namespace, retrievedAt: new Date().toISOString(), verified: false };
  const stored = await auth.database.genreMapping.findUnique({ where: key });

  if (!stored)
    await auth.database.genreMapping.create({
      data: { namespace: 'smotret', externalId, genreId: current.id, provenance },
    });

  try {
    await expect(
      service.reviewMapping('smotret', externalId, { action: GenreMappingAction.Verify }),
    ).rejects.toMatchObject({ httpStatus: 409, code: ApiErrorCode.Conflict });
  } finally {
    if (!stored) await auth.database.genreMapping.delete({ where: key });
  }
});

test('refresh and verify report an invalid provider response as 502', async () => {
  const current = await genre();
  const externalId = await mapping(current.id);
  const invalid = new ApiException(502, ApiErrorCode.InvalidResponse, 'Invalid provider response');
  const expected = { httpStatus: 502, code: ApiErrorCode.InvalidResponse };
  fetchGenres.mockRejectedValue(invalid);

  await expect(service.refresh(namespace, Locale.En)).rejects.toMatchObject(expected);
  await expect(
    service.reviewMapping(namespace, externalId, { action: GenreMappingAction.Verify }),
  ).rejects.toMatchObject(expected);
});

test('map changes the genre without verification, and rejects an unknown genre key', async () => {
  const [current, target] = [await genre(), await genre()];
  const externalId = await mapping(current.id);
  const request = { action: GenreMappingAction.Map, genreKey: target.key };

  await expect(
    service.reviewMapping(namespace, externalId, { ...request, genreKey: `${namespace}:none` }),
  ).rejects.toMatchObject({ httpStatus: 404 });
  expect(await service.reviewMapping(namespace, externalId, request)).toMatchObject({
    mapping: { genreId: target.id, verified: false },
    entriesStale: true,
  });
});

test('verify reads the TMDB film and TV genre lists', async () => {
  const current = await genre();
  // Unique IDs, so that the seeded TMDB mappings stay unchanged.
  const listed = Math.floor(Math.random() * 1e9) + 1e9;
  const [known, unknown] = [String(listed), String(listed + 1)];
  const provenance = { source: namespace, retrievedAt: new Date().toISOString(), verified: false };
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const genres = (input as URL).pathname.includes('/tv/') ? [{ id: listed, name: 'Soap' }] : [];

    return new Response(JSON.stringify({ genres }));
  });
  const client = new TmdbClient(
    { origin: 'https://api.themoviedb.org', accessToken: 'fixture', timeoutMs: 1000, retries: 0 },
    { acquire: async () => undefined, coolDown: async () => undefined },
    fetcher,
  );
  const tmdb = new CatalogGenreService(auth.database, environment.catalog, [
    new TmdbGenreAdapter(client),
  ]);
  const request = { action: GenreMappingAction.Verify };
  await auth.database.genreMapping.createMany({
    data: [known, unknown].map((externalId) => ({
      namespace: 'tmdb',
      externalId,
      genreId: current.id,
      provenance,
    })),
  });

  try {
    expect(await tmdb.reviewMapping('tmdb', known, request)).toMatchObject({
      mapping: { genreId: current.id, verified: true },
    });
    await expect(tmdb.reviewMapping('tmdb', unknown, request)).rejects.toMatchObject({
      httpStatus: 409,
    });
  } finally {
    await auth.database.genreMapping.deleteMany({
      where: { namespace: 'tmdb', externalId: { in: [known, unknown] } },
    });
  }
});
