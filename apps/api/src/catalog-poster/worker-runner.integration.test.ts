import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import {
  Category,
  emptySnapshot,
  Granularity,
  storedPosterPath,
  type Snapshot,
} from '@filecab/contracts';
import { validateEnvironment } from '../config/environment';
import { createDatabaseClient } from '../database/client';
import type { PrismaClient } from '../generated/prisma/client';
import { LibraryMutationService } from '../library/mutation.service';
import { CatalogPosterService } from './catalog-poster.service';
import { KinopoiskDayBudget } from '../catalog/kinopoisk-day-budget';
import { selectLookupTitles } from './worker-queue';
import { CatalogPosterWorker, WORKER_LEASE } from './worker-runner';

const HOST = 'https://avatars.mds.yandex.net/get-kinopoisk-image';

let database: PrismaClient;
let directory: string;
let catalogIds: string[];
let ownerIds: string[];
let running: Array<{ onModuleDestroy(): Promise<void> }>;

/** The requests in order: `token`, `lookup` and `image <name>`. */
let requests: string[];

/** The TMDB IDs of each lookup. */
let lookups: URLSearchParams[];

/** The fake token status and lookup answers. A test can change them. */
let remaining: number;
let lookupAnswer: (parameters: URLSearchParams) => Response;
let imageAnswer: (name: string) => Response;

/** Answers with a small JPEG file. */
function image(): Response {
  return new Response(Buffer.alloc(1000, 7), { headers: { 'Content-Type': 'image/jpeg' } });
}

/** Builds one lookup result. */
function movie(tmdb: number, url = `${HOST}/${tmdb}/orig`, type = 'movie', isSeries = false) {
  return { id: tmdb + 1, type, isSeries, externalId: { tmdb }, poster: { url } };
}

/** Answers a lookup with the given results. */
function docs(...results: unknown[]): Response {
  return Response.json({ docs: results, hasNext: false });
}

/** Replaces Kinopoisk and the TMDB image origin. */
const fakeFetch: typeof fetch = async (input) => {
  const url = new URL(String(input));

  if (url.pathname === '/v1.5/token') {
    requests.push('token');
    const [{ resetAt }] = await database.$queryRaw<[{ resetAt: Date }]>`
      SELECT now() + interval '5 hours' AS "resetAt"`;

    return Response.json({
      requestsLimit: 200,
      requestsRemaining: remaining,
      resetAt: resetAt.toISOString(),
    });
  }

  if (url.pathname === '/v1.5/movie') {
    requests.push('lookup');
    lookups.push(url.searchParams);

    return lookupAnswer(url.searchParams);
  }

  const name = url.pathname.split('/').at(-1)!;
  requests.push(`image ${name}`);

  return imageAnswer(name);
};

/** Builds the poster service and the worker of one instance. */
function instance(values: Record<string, string> = {}, maxBytes?: number, leaseRenewMs?: number) {
  const base = validateEnvironment({
    DATABASE_URL: process.env.DATABASE_URL,
    NODE_ENV: 'test',
    WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
    EXTENSION_ORIGINS: `chrome-extension://${'a'.repeat(32)}`,
    GOOGLE_ENABLED: 'false',
    SESSION_SECRET: Buffer.alloc(32, 43).toString('base64'),
    SMOTRET_ENABLED: 'false',
    SHIKIMORI_ENABLED: 'false',
    KINOPOISK_ENABLED: 'true',
    KINOPOISK_API_KEY: 'fixture-key',
    TMDB_ENABLED: 'true',
    TMDB_ACCESS_TOKEN: 'fixture-token',
    CATALOG_SCHEDULE_ENABLED: 'true',
    CATALOG_POSTER_DIR: directory,
    CATALOG_POSTER_DOWNLOADS_PER_SECOND: '40',
    ...values,
  });
  const environment = {
    ...base,
    catalog: {
      ...base.catalog,
      posters: { ...base.catalog.posters, maxBytes: maxBytes ?? base.catalog.posters.maxBytes },
    },
  };
  const service = new CatalogPosterService(database, environment, fakeFetch);
  const mutations = new LibraryMutationService(database);
  const worker = new CatalogPosterWorker(database, environment, service, mutations, null, {
    fetch: fakeFetch,
    paceMs: 0,
    leaseRenewMs,
  });
  running.push(worker, service);

  return { service, worker, mutations };
}

/** Stores a catalog item with a TMDB poster, a stored file path and a TMDB reference. */
async function item(
  name: string,
  tmdb: number,
  popularity: number | null = null,
  category = Category.Films,
): Promise<string> {
  const id = randomUUID();
  catalogIds.push(id);
  await database.catalogItem.create({
    data: {
      id,
      category,
      granularity: category === Category.Films ? Granularity.Film : Granularity.Series,
      popularity,
      snapshot: {
        ...emptySnapshot(),
        titles: { en: name },
        posterUrl: `https://image.tmdb.org/t/p/w342/${name}.jpg`,
        posterUrlRu: storedPosterPath(id),
      } as object,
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

/** Adds a library entry that links a catalog item. */
async function linkEntry(catalogId: string): Promise<void> {
  const ownerId = randomUUID();
  ownerIds.push(ownerId);
  await database.user.create({ data: { id: ownerId, googleSubject: `worker-${ownerId}` } });
  await database.userLibrary.create({ data: { ownerId } });
  const item = await database.catalogItem.findUniqueOrThrow({ where: { id: catalogId } });
  await new LibraryMutationService(database).create(ownerId, {
    category: item.category as Category,
    entryId: randomUUID(),
    catalogId,
    fields: {},
    snapshot: item.snapshot as unknown as Snapshot,
  });
}

/** Reads the Russia link of an item. */
async function russianLink(id: string): Promise<string> {
  const { snapshot } = await database.catalogItem.findUniqueOrThrow({ where: { id } });

  return (snapshot as { posterUrlRu: string }).posterUrlRu;
}

/** Returns the downloaded file names, in order. */
function downloaded(): string[] {
  return requests.flatMap((request) =>
    request.startsWith('image ') ? [request.slice('image '.length)] : [],
  );
}

/** Deletes the shared worker, budget and limiter state. */
async function clearState(): Promise<void> {
  await database.catalogPoster.deleteMany();
  await database.kinopoiskDayBudget.deleteMany();
  await database.catalogScheduledRun.deleteMany({
    where: { job: { startsWith: 'catalog-poster' } },
  });
  await database.providerRequestSlot.deleteMany({
    where: { provider: { startsWith: 'tmdb-image' } },
  });
  await database.providerPause.deleteMany({
    where: {
      OR: [{ provider: { startsWith: 'catalog-poster' } }, { provider: 'tmdb-image' }],
    },
  });
}

beforeAll(() => {
  database = createDatabaseClient(process.env.DATABASE_URL!);
});

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'filecab-worker-'));
  catalogIds = [];
  ownerIds = [];
  running = [];
  requests = [];
  lookups = [];
  remaining = 200;
  lookupAnswer = () => docs();
  imageAnswer = () => image();
  await clearState();
});

afterEach(async () => {
  await Promise.all(running.map((part) => part.onModuleDestroy()));
  await database.user.deleteMany({ where: { id: { in: ownerIds } } });
  await database.catalogItem.deleteMany({ where: { id: { in: catalogIds } } });
  await clearState();
  await rm(directory, { recursive: true, force: true });
});

afterAll(async () => {
  await database.$disconnect();
});

test('uses only matching Kinopoisk results, publishes them and downloads the rest', async () => {
  const found = await item('found', 1);
  const wrongType = await item('type', 2);
  const tmdbHost = await item('host', 3);
  const show = await item('show', 4, null, Category.Tv);
  lookupAnswer = (parameters) =>
    parameters.getAll('type').includes('movie')
      ? docs(
          movie(1),
          movie(2, `${HOST}/2/orig`, 'anime'),
          movie(3, 'https://image.tmdb.org/t/p/w342/host.jpg'),
          movie(999),
        )
      : docs();
  await linkEntry(found);

  await instance().worker.tick();

  expect(lookups.map((parameters) => parameters.getAll('type').join())).toEqual([
    'movie,cartoon,anime',
    'tv-series,animated-series,anime',
  ]);
  expect(lookups[0]!.getAll('externalId.tmdb').sort()).toEqual(['1', '2', '3']);
  expect(await russianLink(found)).toBe(`${HOST}/1/orig`);
  const entry = await database.libraryEntry.findFirstOrThrow({ where: { catalogId: found } });
  const published = await new LibraryMutationService(database).get(entry.ownerId, entry.id);
  expect(published.snapshot.posterUrlRu).toBe(`${HOST}/1/orig`);

  for (const id of [wrongType, tmdbHost, show])
    expect(await russianLink(id)).toBe(storedPosterPath(id));

  expect(downloaded().sort()).toEqual(['host.jpg', 'show.jpg', 'type.jpg']);
});

test('marks an anime film, but not a film with the TMDB number of an anime series', async () => {
  const film = await item('film', 1);
  const sameNumber = await item('number', 2);
  const disputed = await item('disputed', 3);
  lookupAnswer = (parameters) =>
    parameters.getAll('type').includes('movie')
      ? docs(
          movie(1, undefined, 'anime'),
          movie(2, undefined, 'anime', true),
          movie(3, undefined, 'anime'),
          movie(3),
        )
      : docs();

  await instance().worker.tick();

  const marked = await database.catalogItem.findMany({
    where: { id: { in: [film, sameNumber, disputed] }, isAnime: true },
  });

  expect(marked.map(({ id }) => id)).toEqual([film]);
  expect(await russianLink(film)).toBe(storedPosterPath(film));

  // A marked title needs no other lookup.
  const titles = await selectLookupTitles(database, 'infinity');

  expect(titles.map(({ catalogId }) => catalogId)).not.toContain(film);
});

test('without budget it downloads library titles first, then popular titles', async () => {
  remaining = 0;
  await item('unknown', 1);
  await item('popular', 2, 10);
  await linkEntry(await item('library', 3, 1));
  const service = instance().worker;

  await service.tick();
  await service.tick();

  expect(downloaded()).toEqual(['library.jpg', 'popular.jpg', 'unknown.jpg']);
  expect(lookups).toEqual([]);
});

test('the day-limit response stops the lookups until the reset', async () => {
  await item('film', 1);
  await item('show', 2, null, Category.Tv);
  lookupAnswer = () => Response.json({ message: 'Превышен дневной лимит!' }, { status: 403 });

  await instance().worker.tick();

  expect(lookups).toHaveLength(1);
  expect(downloaded()).toHaveLength(2);
  const [budget] = await database.kinopoiskDayBudget.findMany();
  expect(budget!.exhausted).toBe(true);
});

test('a later found link deletes the stored file, on a check of the next day', async () => {
  const id = await item('later', 1);
  const { service, worker } = instance();
  await worker.tick();
  expect(await service.file(id)).not.toBeNull();

  await database.$executeRaw`
    UPDATE "CatalogItem" SET "posterCheckedAt" = now() - interval '2 days'
    WHERE "id" = ${id}::uuid`;
  await database.catalogScheduledRun.deleteMany({
    where: { job: { startsWith: 'catalog-poster' } },
  });
  lookupAnswer = () => docs(movie(1));
  await worker.tick();

  expect(await russianLink(id)).toBe(`${HOST}/1/orig`);
  expect(await service.file(id)).toBeNull();
});

test('the next run publishes a link that a stopped process stored, and deletes the file', async () => {
  const stored = await item('stored', 1);
  const fileless = await item('fileless', 2);
  imageAnswer = (name) => (name === 'stored.jpg' ? image() : new Response(null, { status: 404 }));
  const { service, worker } = instance({ KINOPOISK_POSTER_SHARE: '0' });
  await linkEntry(stored);
  await linkEntry(fileless);
  await worker.tick();
  expect(await service.file(stored)).not.toBeNull();

  // The state after a stop between the stored link and its publication.
  for (const id of [stored, fileless])
    await database.$executeRaw`
      UPDATE "CatalogItem" SET "snapshot" = jsonb_set(
        "snapshot", '{posterUrlRu}', to_jsonb(${`${HOST}/${id}/orig`}::text)
      )
      WHERE "id" = ${id}::uuid`;
  await database.catalogScheduledRun.deleteMany({
    where: { job: { startsWith: 'catalog-poster' } },
  });
  await worker.tick();

  const mutations = new LibraryMutationService(database);

  for (const id of [stored, fileless]) {
    const entry = await database.libraryEntry.findFirstOrThrow({ where: { catalogId: id } });
    const published = await mutations.get(entry.ownerId, entry.id);
    expect(published.snapshot.posterUrlRu).toBe(`${HOST}/${id}/orig`);
  }

  expect(await service.file(stored)).toBeNull();
});

test('a temporary failure keeps the run open for a new try, but not for ever', async () => {
  await item('flaky', 1);
  imageAnswer = () => new Response(null, { status: 503 });
  const { worker } = instance({ KINOPOISK_POSTER_SHARE: '0' });
  const endWait = () => database.$executeRaw`
    UPDATE "ProviderPause" SET "pausedUntil" = now()
    WHERE "provider" LIKE 'catalog-poster-wait:%'`;
  await worker.tick();
  await endWait();
  await worker.tick();
  expect(downloaded()).toEqual(['flaky.jpg', 'flaky.jpg']);

  await database.$executeRaw`
    UPDATE "CatalogScheduledRun" SET "startedAt" = now() - interval '7 hours'
    WHERE "job" = 'catalog-poster'`;
  const finished = () =>
    database.catalogScheduledRun.count({ where: { job: 'catalog-poster-finished' } });
  expect(await finished()).toBe(0);
  await endWait();
  await worker.tick();

  expect(await finished()).toBe(1);
});

test('lookups take library titles first, then titles that never had a check', async () => {
  const repeated = await item('repeated', 1, 100);
  const fresh = await item('fresh', 2, 10);
  const linkedRepeated = await item('linked-repeated', 3, 5);
  const linkedFresh = await item('linked-fresh', 4, 1);
  await linkEntry(linkedRepeated);
  await linkEntry(linkedFresh);
  await database.$executeRaw`
    UPDATE "CatalogItem" SET "posterCheckedAt" = now() - interval '2 days'
    WHERE "id" IN (${repeated}::uuid, ${linkedRepeated}::uuid)`;

  const titles = await selectLookupTitles(database, 'infinity');

  expect(titles.map((title) => title.catalogId).filter((id) => catalogIds.includes(id))).toEqual([
    linkedRepeated,
    linkedFresh,
    fresh,
    repeated,
  ]);
});

test('a lost lease stops the publications, and a later run finishes them', async () => {
  const ids = [await item('first', 1, 10), await item('second', 2, 5)];

  for (const id of ids) await linkEntry(id);

  lookupAnswer = () => docs(movie(1), movie(2));
  const { worker, mutations } = instance({}, undefined, 0);
  const publish = mutations.refreshCatalogEntries.bind(mutations);
  const published = vi
    .spyOn(mutations, 'refreshCatalogEntries')
    .mockImplementation(async (catalogId) => {
      // Another instance takes the lease during the first publication.
      await database.$executeRaw`
        UPDATE "ProviderPause" SET "pausedUntil" = now() + interval '1 minute'
        WHERE "provider" = ${WORKER_LEASE}`;

      return publish(catalogId);
    });

  await worker.tick();

  expect(published).toHaveBeenCalledTimes(1);
  expect(await russianLink(ids[1]!)).toBe(`${HOST}/2/orig`);

  await database.providerPause.deleteMany({ where: { provider: WORKER_LEASE } });
  await instance().worker.tick();

  expect(lookups).toHaveLength(1);
  const entry = await database.libraryEntry.findFirstOrThrow({ where: { catalogId: ids[1]! } });
  const current = await mutations.get(entry.ownerId, entry.id);
  expect(current.snapshot.posterUrlRu).toBe(`${HOST}/2/orig`);
});

test('a failed download waits, but the title stays in the lookup', async () => {
  const id = await item('gone', 1);
  imageAnswer = () => new Response(null, { status: 404 });
  const { worker } = instance({ KINOPOISK_POSTER_SHARE: '0' });
  await worker.tick();
  await database.catalogScheduledRun.deleteMany({
    where: { job: { startsWith: 'catalog-poster' } },
  });
  await worker.tick();
  expect(downloaded()).toEqual(['gone.jpg']);

  await database.catalogScheduledRun.deleteMany({
    where: { job: { startsWith: 'catalog-poster' } },
  });
  lookupAnswer = () => docs(movie(1));
  await instance().worker.tick();

  expect(await russianLink(id)).toBe(`${HOST}/1/orig`);
});

test('a full store stops new titles, but a stale file is replaced', async () => {
  const first = await item('first', 1, 10);
  await item('second', 2, 5);
  // The worker share of 2500 bytes is 2000 bytes, so it holds 2 files of 1000 bytes.
  await item('third', 3, 1);
  const { worker } = instance({ KINOPOISK_POSTER_SHARE: '0' }, 2500);
  await worker.tick();
  expect(downloaded()).toEqual(['first.jpg', 'second.jpg']);

  await database.$executeRaw`
    UPDATE "CatalogItem" SET "snapshot" = jsonb_set(
      "snapshot", '{posterUrl}', '"https://image.tmdb.org/t/p/w342/changed.jpg"'
    )
    WHERE "id" = ${first}::uuid`;
  await database.catalogScheduledRun.deleteMany({
    where: { job: { startsWith: 'catalog-poster' } },
  });
  requests = [];
  await worker.tick();

  expect(downloaded()).toEqual(['changed.jpg']);
});

test('one instance works, and another one continues the run after a stop', async () => {
  await item('first', 1, 10);
  await item('second', 2, 5);
  const stopped = instance({ KINOPOISK_POSTER_SHARE: '0' });
  imageAnswer = () => {
    void stopped.worker.onModuleDestroy();

    return image();
  };
  await stopped.worker.tick();
  expect(downloaded()).toEqual(['first.jpg']);

  imageAnswer = () => image();
  const next = instance({ KINOPOISK_POSTER_SHARE: '0' }).worker;
  await database.$executeRaw`
    UPDATE "ProviderPause" SET "pausedUntil" = now() + interval '1 minute'
    WHERE "provider" = ${WORKER_LEASE}`;
  await next.tick();
  expect(downloaded()).toEqual(['first.jpg']);

  await database.providerPause.deleteMany({ where: { provider: WORKER_LEASE } });
  await next.tick();
  expect(downloaded()).toEqual(['first.jpg', 'second.jpg']);
});

test('does not start without the schedule setting', async () => {
  await item('film', 1);

  await instance({ CATALOG_SCHEDULE_ENABLED: 'false' }).worker.tick();

  expect(requests).toEqual([]);
});

test('counts search requests before and after the token read', async () => {
  const budget = new KinopoiskDayBudget(database, 200);
  await Promise.all(Array.from({ length: 5 }, () => budget.countRequest()));
  const [{ resetAt }] = await database.$queryRaw<[{ resetAt: Date }]>`
    SELECT now() + interval '5 hours' AS "resetAt"`;

  await budget.saveToken({
    requestsLimit: 200,
    requestsRemaining: 199,
    resetAt: resetAt.toISOString(),
  });
  await budget.countRequest();

  const rows = await database.kinopoiskDayBudget.findMany();
  expect(rows.map((row) => row.requestsUsed)).toEqual([6]);
});
