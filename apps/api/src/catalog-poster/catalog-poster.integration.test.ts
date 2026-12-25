import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { Category, emptySnapshot, Granularity, storedPosterPath } from '@filecab/contracts';
import { validateEnvironment } from '../config/environment';
import { createDatabaseClient } from '../database/client';
import type { PrismaClient } from '../generated/prisma/client';
import { createApiApplication } from '../http/application';
import { CatalogPosterService, type PosterWaitLimits } from './catalog-poster.service';
import {
  CatalogPosterOrigin,
  CatalogPosterState,
  PosterOutcomeStatus,
} from './models/catalog-poster';

const STORED = PosterOutcomeStatus.Stored;

const IMAGE = Buffer.alloc(1000, 7);

const PAUSE_NAMES = ['tmdb-image', 'catalog-poster-full-warning'];

const SLOT_NAMES = ['tmdb-image', 'tmdb-image-active', 'tmdb-image-route-waits'];

const KINOPOISK_LINK = 'https://avatars.mds.yandex.net/get-kinopoisk-image/1/a/orig';

let database: PrismaClient;
let directory: string;
let catalogIds: string[];
let ownerIds: string[];
let services: CatalogPosterService[];

/** The requested image names, in order. */
let downloads: string[];

/** Answers an image request. A test can replace it. */
let answer: (name: string) => Promise<Response>;

/** Answers with a small JPEG file. */
function imageResponse(): Response {
  return new Response(IMAGE, { headers: { 'Content-Type': 'image/jpeg' } });
}

/** Replaces the TMDB image origin. */
const imageFetch: typeof fetch = (input) => {
  const name = String(input).split('/').at(-1)!;
  downloads.push(name);

  return answer(name);
};

/** Builds the environment of an API with the temporary store. */
function environment(values: Record<string, string> = {}) {
  return validateEnvironment({
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: 'test',
    WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
    EXTENSION_ORIGINS: `chrome-extension://${'a'.repeat(32)}`,
    GOOGLE_ENABLED: 'false',
    SESSION_SECRET: Buffer.alloc(32, 43).toString('base64'),
    SMOTRET_ENABLED: 'false',
    KINOPOISK_ENABLED: 'false',
    SHIKIMORI_ENABLED: 'false',
    TMDB_ENABLED: 'true',
    TMDB_ACCESS_TOKEN: 'fixture-token',
    CATALOG_POSTER_DIR: directory,
    CATALOG_POSTER_DOWNLOADS_PER_SECOND: '40',
    ...values,
  });
}

/** Builds the service of one API instance. `maxBytes` can be below the configurable minimum. */
function instance(
  limits: Partial<PosterWaitLimits> = {},
  settings: { maxBytes?: number; perSecond?: number } = {},
): CatalogPosterService {
  const base = environment();
  const posters = {
    ...base.catalog.posters,
    maxBytes: settings.maxBytes ?? base.catalog.posters.maxBytes,
    downloadsPerSecond: settings.perSecond ?? base.catalog.posters.downloadsPerSecond,
  };
  const service = new CatalogPosterService(
    database,
    { ...base, catalog: { ...base.catalog, posters } },
    imageFetch,
    limits,
  );
  services.push(service);

  return service;
}

/** Stores a catalog item. By default it has a TMDB poster and a stored file path. */
async function item(name = 'poster', links: { ru?: string | null } = {}): Promise<string> {
  const id = randomUUID();
  catalogIds.push(id);
  await database.catalogItem.create({
    data: {
      id,
      category: Category.Films,
      granularity: Granularity.Film,
      snapshot: {
        ...emptySnapshot(),
        titles: { en: name },
        posterUrl: `https://image.tmdb.org/t/p/w342/${name}.jpg`,
        posterUrlRu: links.ru === undefined ? storedPosterPath(id) : links.ru,
      } as object,
    },
  });

  return id;
}

/** Changes the TMDB poster of a catalog item, as a detail refresh does. */
async function changePoster(catalogId: string, name: string): Promise<void> {
  const { snapshot } = await database.catalogItem.findUniqueOrThrow({ where: { id: catalogId } });
  await database.catalogItem.update({
    where: { id: catalogId },
    data: {
      snapshot: {
        ...(snapshot as object),
        posterUrl: `https://image.tmdb.org/t/p/w342/${name}.jpg`,
      },
    },
  });
}

/** Adds a library entry that links a catalog item. */
async function linkEntry(catalogId: string): Promise<void> {
  const ownerId = randomUUID();
  ownerIds.push(ownerId);
  await database.user.create({ data: { id: ownerId, googleSubject: `poster-${ownerId}` } });
  await database.userLibrary.create({ data: { ownerId } });
  await database.libraryEntry.create({
    data: { id: randomUUID(), ownerId, catalogId, document: {} },
  });
}

/** Writes the claim of another instance. It ends after the given seconds of database time. */
async function foreignClaim(catalogId: string, seconds: number): Promise<void> {
  await database.catalogPoster.deleteMany({ where: { catalogId } });
  await database.$executeRaw`
    INSERT INTO "CatalogPoster" ("catalogId", "state", "claimedUntil", "origin")
    VALUES (
      ${catalogId}::uuid,
      ${CatalogPosterState.Downloading},
      now() + ${seconds} * interval '1 second',
      ${CatalogPosterOrigin.Resolve}
    )`;
}

/** Stores the poster of a new item and sets its last access. */
async function storedItem(service: CatalogPosterService, name: string, accessedHoursAgo: number) {
  const id = await item(name);
  expect((await service.resolve(id)).status).toBe(STORED);
  await database.$executeRaw`
    UPDATE "CatalogPoster" SET "lastAccessedAt" = now() - ${accessedHoursAgo} * interval '1 hour'
    WHERE "catalogId" = ${id}::uuid`;

  return id;
}

/** Holds all image requests until the test releases them. */
function heldAnswer(): () => void {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  answer = async () => {
    await gate;

    return imageResponse();
  };

  return release;
}

/** Deletes the poster rows and the shared limiter state. */
async function clearState(): Promise<void> {
  await database.catalogPoster.deleteMany();
  await database.providerRequestSlot.deleteMany({ where: { provider: { in: SLOT_NAMES } } });
  await database.providerPause.deleteMany({ where: { provider: { in: PAUSE_NAMES } } });
}

beforeAll(() => {
  database = createDatabaseClient(process.env.DATABASE_URL!);
});

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'filecab-posters-'));
  catalogIds = [];
  ownerIds = [];
  services = [];
  downloads = [];
  answer = async () => imageResponse();
  await clearState();
});

afterEach(async () => {
  await Promise.all(services.map((service) => service.onModuleDestroy()));
  await database.user.deleteMany({ where: { id: { in: ownerIds } } });
  await database.catalogItem.deleteMany({ where: { id: { in: catalogIds } } });
  await clearState();
  await rm(directory, { recursive: true, force: true });
});

afterAll(async () => {
  await database.$disconnect();
});

test('1,000 parallel requests in two instances give one download', async () => {
  const first = instance();
  const second = instance();
  const id = await item();
  answer = async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));

    return imageResponse();
  };

  const outcomes = await Promise.all(
    Array.from({ length: 1000 }, (_, index) => (index % 2 ? first : second).resolve(id)),
  );

  expect(downloads).toEqual(['poster.jpg']);
  // Each instance lets 200 requests wait. The others get their answer at once.
  const count = (status: PosterOutcomeStatus) =>
    outcomes.filter((outcome) => outcome.status === status).length;
  expect(count(STORED)).toBe(400);
  expect(count(PosterOutcomeStatus.Busy)).toBe(600);
  expect((await second.file(id))?.bytes.byteLength).toBe(IMAGE.byteLength);
});

test('a fresh claim makes others wait, and an expired claim is taken again', async () => {
  const service = instance({ routeWaitMs: 300 });
  const id = await item();
  await foreignClaim(id, 30);

  expect(await service.resolve(id)).toEqual({
    status: PosterOutcomeStatus.Busy,
    retryAfterSeconds: 5,
  });
  expect(downloads).toEqual([]);

  await foreignClaim(id, -1);

  expect((await service.resolve(id)).status).toBe(STORED);
  expect(downloads).toHaveLength(1);
});

test('a file that is missing from the disk is downloaded again', async () => {
  const service = instance();
  const id = await item();
  await service.resolve(id);
  await rm(join(directory, id.slice(0, 2), `${id}.jpg`));

  expect(await service.file(id)).toBeNull();
  expect((await service.resolve(id)).status).toBe(STORED);
  expect(await service.file(id)).not.toBeNull();
});

test('a changed TMDB poster replaces a pinned file, and the old file stays until then', async () => {
  const service = instance();
  const id = await item('old');
  await linkEntry(id);
  await service.resolve(id);
  await changePoster(id, 'new');
  const replacement = Buffer.alloc(1200, 9);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  answer = async () => {
    await gate;

    return new Response(replacement, { headers: { 'Content-Type': 'image/png' } });
  };

  const running = service.downloadForWorker(id);
  await vi.waitFor(() => expect(downloads).toEqual(['old.jpg', 'new.jpg']));
  expect(Buffer.from((await service.file(id))!.bytes).equals(IMAGE)).toBe(true);

  release();
  expect((await running).status).toBe(STORED);
  const file = (await service.file(id))!;
  expect(Buffer.from(file.bytes).equals(replacement)).toBe(true);
  expect(file.contentType).toBe('image/png');
  expect((await service.storeSize()).usedBytes).toBe(replacement.byteLength);

  // The new file is current, so nothing downloads it again.
  await service.resolve(id);
  await service.downloadForWorker(id);
  expect(downloads).toHaveLength(2);
});

test('a resolve request replaces a stale file one time for two instances', async () => {
  const pair = [instance(), instance()];
  const id = await item('old');
  await pair[0]!.resolve(id);
  await changePoster(id, 'new');

  const outcomes = await Promise.all(
    Array.from({ length: 20 }, (_, index) => pair[index % 2]!.resolve(id)),
  );

  expect(outcomes.every((outcome) => outcome.status === STORED)).toBe(true);
  expect(downloads).toEqual(['old.jpg', 'new.jpg']);
});

test.each([
  [404, PosterOutcomeStatus.Unavailable],
  [500, PosterOutcomeStatus.Busy],
  [429, PosterOutcomeStatus.Paused],
])('a stale file stays in use when its replacement gives %i', async (status, expected) => {
  const service = instance();
  const id = await item('old');
  await service.resolve(id);
  await changePoster(id, 'new');
  answer = async () => new Response('error', { status });

  expect((await service.downloadForWorker(id)).status).toBe(expected);
  expect((await service.resolve(id)).status).toBe(STORED);
  expect(await service.file(id)).not.toBeNull();

  // The failed replacement holds no claim, so the next try downloads the new file.
  await database.providerPause.deleteMany({ where: { provider: { in: PAUSE_NAMES } } });
  answer = async () => imageResponse();
  downloads = [];
  expect((await service.downloadForWorker(id)).status).toBe(STORED);
  expect(downloads).toEqual(['new.jpg']);
});

test('the worker replaces a stale file when the store is at its share', async () => {
  const service = instance({}, { maxBytes: 5000 });
  const ids = await Promise.all(['a', 'b', 'c', 'd'].map((name) => item(name)));
  for (const id of ids) await service.downloadForWorker(id);
  await changePoster(ids[0]!, 'new');

  expect((await service.downloadForWorker(ids[0]!)).status).toBe(STORED);
  expect(downloads.at(-1)).toBe('new.jpg');
  expect((await service.storeSize()).usedBytes).toBe(4000);
});

test('a request above the rate waits and then gives up its claim', async () => {
  const service = instance({ routeWaitMs: 400 }, { perSecond: 1 });
  const [first, second] = [await item('one'), await item('two')];

  expect((await service.resolve(first)).status).toBe(STORED);
  expect((await service.resolve(second)).status).toBe(PosterOutcomeStatus.Busy);
  expect(await database.catalogPoster.count({ where: { catalogId: second } })).toBe(0);
  expect(downloads).toEqual(['one.jpg']);
});

test('a request above the waiting limit does not wait', async () => {
  const release = heldAnswer();
  const service = instance({ maxWaiting: 2 }, { perSecond: 1 });
  const ids = [await item('one'), await item('two'), await item('three')];
  const first = service.resolve(ids[0]!);
  await vi.waitFor(() => expect(downloads).toHaveLength(1));
  const second = service.resolve(ids[1]!);
  await vi.waitFor(async () =>
    expect(await database.catalogPoster.count({ where: { catalogId: ids[1]! } })).toBe(1),
  );

  expect((await service.resolve(ids[2]!)).status).toBe(PosterOutcomeStatus.Busy);

  release();
  expect((await first).status).toBe(STORED);
  expect((await second).status).toBe(STORED);
  expect(downloads).toEqual(['one.jpg', 'two.jpg']);
});

test('each request for one poster takes a waiting place until its client disconnects', async () => {
  const release = heldAnswer();
  const service = instance({ maxWaiting: 2 });
  const id = await item();
  const client = new AbortController();
  const first = service.resolve(id);
  const second = service.resolve(id, client.signal);
  await vi.waitFor(() => expect(downloads).toHaveLength(1));

  expect((await service.resolve(id)).status).toBe(PosterOutcomeStatus.Busy);

  client.abort();
  expect((await second).status).toBe(PosterOutcomeStatus.Busy);
  const third = service.resolve(id);
  // The place is taken again when a further request gets its answer at once.
  expect((await service.resolve(id)).status).toBe(PosterOutcomeStatus.Busy);

  release();
  expect((await first).status).toBe(STORED);
  expect((await third).status).toBe(STORED);
  expect(downloads).toHaveLength(1);
  // A stored file needs no waiting place.
  const later = await Promise.all(Array.from({ length: 10 }, () => service.resolve(id)));
  expect(later.every((outcome) => outcome.status === STORED)).toBe(true);
});

test('at most 4 downloads run at the same time in all instances', async () => {
  let active = 0;
  let most = 0;
  answer = async () => {
    active += 1;
    most = Math.max(most, active);
    await new Promise((resolve) => setTimeout(resolve, 150));
    active -= 1;

    return imageResponse();
  };
  const pair = [instance(), instance()];
  const ids = await Promise.all(Array.from({ length: 12 }, (_, index) => item(`p${index}`)));

  const outcomes = await Promise.all(ids.map((id, index) => pair[index % 2]!.resolve(id)));

  expect(outcomes.every((outcome) => outcome.status === STORED)).toBe(true);
  expect(most).toBe(4);
});

test('a resolve request goes before a waiting worker download of another instance', async () => {
  const route = instance({}, { perSecond: 1 });
  const worker = instance({}, { perSecond: 1 });
  await route.resolve(await item('first'));
  const background = worker.downloadForWorker(await item('worker'));
  await new Promise((resolve) => setTimeout(resolve, 100));

  await Promise.all([
    route.resolve(await item('route1')),
    route.resolve(await item('route2')),
    background,
  ]);

  expect(downloads.at(-1)).toBe('worker.jpg');
  expect(downloads).toHaveLength(4);
});

test('a TMDB refusal stops the downloads of all instances, but not stored files', async () => {
  const [first, second] = [instance(), instance()];
  const kept = await item('kept');
  await first.resolve(kept);
  answer = async () => new Response('limit', { status: 429 });

  const refused = await first.resolve(await item('refused'));

  expect(refused).toMatchObject({ status: PosterOutcomeStatus.Paused });
  expect((await second.resolve(await item('later'))).status).toBe(PosterOutcomeStatus.Paused);
  expect((await second.downloadForWorker(await item('later'))).status).toBe(
    PosterOutcomeStatus.Paused,
  );
  expect(await second.downloadPauseMs()).toBeGreaterThan(3_500_000);
  expect(downloads).toEqual(['kept.jpg', 'refused.jpg']);
  expect((await second.resolve(kept)).status).toBe(STORED);
});

test('a rejected content type and a rejected file name store nothing', async () => {
  const service = instance();
  answer = async () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } });
  const page = await item('page');
  const badName = await item('../bad');

  expect((await service.resolve(page)).status).toBe(PosterOutcomeStatus.Unavailable);
  expect((await service.resolve(badName)).status).toBe(PosterOutcomeStatus.Unavailable);
  expect(downloads).toEqual(['page.jpg']);
  expect(await database.catalogPoster.count()).toBe(0);
});

test('eviction deletes the oldest unpinned files and does not change the snapshot', async () => {
  const service = instance({}, { maxBytes: 3000 });
  const pinned = await storedItem(service, 'pinned', 9);
  const oldest = await storedItem(service, 'oldest', 8);
  const recent = await storedItem(service, 'recent', 2);
  // The entry appears after the download, so the stored pin is out of date.
  await linkEntry(pinned);

  const incoming = await item('incoming');
  expect((await service.resolve(incoming)).status).toBe(STORED);

  expect(await service.file(pinned)).not.toBeNull();
  expect(await service.file(recent)).not.toBeNull();
  expect(await service.file(incoming)).not.toBeNull();
  expect(await service.file(oldest)).toBeNull();
  expect(await readdir(join(directory, oldest.slice(0, 2)))).not.toContain(`${oldest}.jpg`);
  expect(
    (await database.catalogItem.findUniqueOrThrow({ where: { id: oldest } })).snapshot,
  ).toMatchObject({ posterUrlRu: storedPosterPath(oldest) });
  expect((await service.storeSize()).usedBytes).toBe(3000);
});

test('a failed save keeps the files that it wanted to replace', async () => {
  const service = instance({}, { maxBytes: 2000 });
  const kept = [await storedItem(service, 'a', 5), await storedItem(service, 'b', 4)];
  const incoming = await item('c');
  // A directory with the name of the new file makes the last step of the save fail.
  await mkdir(join(directory, incoming.slice(0, 2), `${incoming}.jpg`), { recursive: true });

  await service.resolve(incoming).catch(() => null);

  for (const id of kept) expect(await service.file(id)).not.toBeNull();
  expect((await service.storeSize()).usedBytes).toBe(2000);
});

test('a store full of pinned files refuses a new file and keeps all files', async () => {
  const service = instance({}, { maxBytes: 2000 });
  const pinned = [await storedItem(service, 'a', 5), await storedItem(service, 'b', 4)];
  for (const id of pinned) await linkEntry(id);

  expect((await service.resolve(await item('c'))).status).toBe(PosterOutcomeStatus.Full);
  for (const id of pinned) expect(await service.file(id)).not.toBeNull();
  expect((await service.storeSize()).usedBytes).toBe(2000);
});

test('the worker stops at 80 % of the cap and deletes no file', async () => {
  const service = instance({}, { maxBytes: 5000 });
  const ids = await Promise.all(['a', 'b', 'c', 'd', 'e'].map((name) => item(name)));

  for (const id of ids.slice(0, 4))
    expect((await service.downloadForWorker(id)).status).toBe(STORED);

  expect((await service.downloadForWorker(ids[4]!)).status).toBe(PosterOutcomeStatus.Full);
  expect(downloads).toHaveLength(4);
  expect((await service.resolve(ids[4]!)).status).toBe(STORED);
});

test('a deleted poster stays deleted when its download is still running', async () => {
  const release = heldAnswer();
  const service = instance();
  const id = await item();
  const running = service.resolve(id);
  await vi.waitFor(() => expect(downloads).toHaveLength(1));

  await service.deleteFile(id);
  release();

  expect((await running).status).toBe(PosterOutcomeStatus.Busy);
  expect(await service.file(id)).toBeNull();
  expect(await database.catalogPoster.count()).toBe(0);
});

test('the startup cleanup deletes only remains of the store', async () => {
  const service = instance();
  const kept = await storedItem(service, 'kept', 1);
  const lost = await storedItem(service, 'lost', 1);
  await rm(join(directory, lost.slice(0, 2), `${lost}.jpg`));
  const live = await item('live');
  await foreignClaim(live, 30);
  const orphan = `ab${randomUUID().slice(2)}`;
  const shard = join(directory, 'ab');
  // No other item of the test uses the directory of the symbolic link.
  const used = [kept, lost, live].map((id) => id.slice(0, 2));
  const linkShard = ['c0', 'c1', 'c2', 'c3'].find((name) => !used.includes(name))!;
  const outside = await mkdtemp(join(tmpdir(), 'filecab-outside-'));
  const old = new Date(Date.now() - 2 * 3_600_000);
  const oldTemporary = `${orphan}.${randomUUID()}.tmp`;
  const survivors = [
    join(shard, `${orphan}.${randomUUID()}.tmp`),
    join(shard, 'holiday.jpg'),
    join(shard, `cd${orphan.slice(2)}.jpg`),
    join(shard, 'notes.tmp'),
    join(directory, `${orphan}.jpg`),
    join(directory, 'photos', `${orphan}.jpg`),
    join(outside, `${linkShard}${orphan.slice(2)}.jpg`),
  ];
  await mkdir(shard, { recursive: true });
  await mkdir(join(directory, 'photos'));
  await mkdir(join(directory, live.slice(0, 2)), { recursive: true });
  await writeFile(join(directory, live.slice(0, 2), `${live}.jpg`), 'live');

  for (const path of [...survivors, join(shard, `${orphan}.jpg`), join(shard, oldTemporary)])
    await writeFile(path, 'file');

  await utimes(join(shard, oldTemporary), old, old);
  await utimes(join(shard, 'notes.tmp'), old, old);
  await symlink(outside, join(directory, linkShard));

  service.onApplicationBootstrap();
  await vi.waitFor(async () => {
    const files = await readdir(shard);
    expect(files).not.toContain(`${orphan}.jpg`);
    expect(files).not.toContain(oldTemporary);
  });
  await service['cleanup'];

  for (const path of survivors)
    expect(await readdir(join(path, '..'))).toContain(path.split('/').at(-1));

  expect(await service.file(kept)).not.toBeNull();
  expect(await readdir(join(directory, live.slice(0, 2)))).toContain(`${live}.jpg`);
  const rows = await database.catalogPoster.findMany({ select: { catalogId: true } });
  expect(rows.map((row) => row.catalogId).sort()).toEqual([kept, live].sort());
  await rm(outside, { recursive: true, force: true });
});

test('the HTTP routes serve files, links, waits and errors', async () => {
  const app: NestExpressApplication = await createApiApplication(environment(), {
    diagnostic: () => undefined,
    catalogModules: { poster: { pollMs: null, fetch: imageFetch } },
    listSync: { pollMs: null },
    catalogMatch: { pollMs: null },
    catalogRefresh: { pollMs: null },
  });

  try {
    await app.listen(0, '127.0.0.1');
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    const resolve = (id: string) =>
      fetch(`${base}/api/v1/catalog/posters/${id}/resolve`, { method: 'POST' });
    const id = await item();
    const link = storedPosterPath(id);

    const missing = await fetch(`${base}${link}`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Cache-Control')).toBe('no-store');

    const resolved = await resolve(id);
    expect(resolved.status).toBe(200);
    expect(await resolved.json()).toEqual({ schemaVersion: 1, posterUrlRu: link });

    const file = await fetch(`${base}${link}`);
    expect(file.status).toBe(200);
    expect(file.headers.get('Cache-Control')).toBe('public, max-age=2592000');
    expect(file.headers.get('Content-Type')).toBe('image/jpeg');
    expect(Buffer.from(await file.arrayBuffer()).equals(IMAGE)).toBe(true);

    for (const name of [`..%2F${id}.jpg`, `${id}.png`, '..%2f..%2fetc%2fpasswd', `${id}`])
      expect((await fetch(`${base}/posters/${name}`)).status).toBe(404);

    const linked = await resolve(await item('linked', { ru: KINOPOISK_LINK }));
    expect(await linked.json()).toEqual({ schemaVersion: 1, posterUrlRu: KINOPOISK_LINK });

    expect((await resolve(await item('none', { ru: null }))).status).toBe(404);
    expect((await resolve(randomUUID())).status).toBe(404);
    expect((await resolve('not-an-id')).status).toBe(400);

    answer = async () => new Response('refused', { status: 403 });
    const queued = await resolve(await item('queued'));
    expect(queued.status).toBe(202);
    expect(Number(queued.headers.get('Retry-After'))).toBeGreaterThan(0);

    const statuses: number[] = [];
    for (let index = 0; index < 120; index += 1) statuses.push((await resolve(id)).status);
    expect(statuses[0]).toBe(200);
    const limited = await resolve(id);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
  } finally {
    await app.close();
  }
});
