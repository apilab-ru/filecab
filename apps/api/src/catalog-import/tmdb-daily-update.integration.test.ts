import { randomUUID } from 'node:crypto';
import {
  ApiErrorCode,
  CatalogImportJobKind,
  CatalogImportJobState,
  CatalogImportOutcome,
  Category,
  emptySnapshot,
} from '@filecab/contracts';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { CatalogGenreResolver } from '../catalog/catalog-genre-resolver';
import { CatalogIdentityService } from '../catalog/catalog-identity.service';
import {
  TMDB_PROVIDER,
  type TmdbChangesQuery,
  type TmdbDiscoverRow,
  type TmdbTitleResult,
} from '../catalog/tmdb.models';
import { validateEnvironment } from '../config/environment';
import { createDatabaseClient } from '../database/client';
import { ApiException } from '../http/api-error';
import { CatalogImportRunner } from './catalog-import-runner';
import { insertImportJob, latestImportJob } from './import-job-store';
import { CatalogImportEntryState } from './models/catalog-import-entry-state';
import { TmdbAgeStage, type TmdbImportApi } from './models/tmdb-import';
import { ageStart, TmdbDailyQueries } from './tmdb-daily-queries';
import { TmdbImportSource } from './tmdb-import-source';

const validated = validateEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
  TMDB_ENABLED: 'true',
  TMDB_ACCESS_TOKEN: 'fixture-token',
  CATALOG_POSTER_DIR: process.env.TMPDIR ?? '/tmp',
});

const database = createDatabaseClient(validated.databaseUrl);

const identity = new CatalogIdentityService(database, new CatalogGenreResolver(database));

const CURRENT_YEAR = new Date().getUTCFullYear();

/** The fixture titles have IDs from this number. */
const FIRST_ID = 980_000_000;

const OWNER_ID = '00000000-0000-4000-8000-000000980000';

/** A catalog item of a test. */
interface StoredTitle {
  /** Days since the last TMDB read. Absent: never read. */
  age?: number;
  linked?: boolean;
  missing?: boolean;
  category?: Category;
}

/** Builds a reference ID of a fixture title. */
function id(number: number, kind = 'movie'): string {
  return `${kind}/${FIRST_ID + number}`;
}

/** Stores a catalog item with a TMDB reference. */
async function store(
  externalId: string,
  { age, linked, missing = false, category = Category.Films }: StoredTitle = {},
): Promise<void> {
  const catalogId = randomUUID();

  await database.catalogItem.create({
    data: {
      id: catalogId,
      category,
      snapshot: { ...emptySnapshot() } as object,
      upstreamMissing: missing,
      references: { create: { source: TMDB_PROVIDER, externalId } },
    },
  });

  if (age !== undefined)
    await database.$executeRaw`
      UPDATE "CatalogItem" SET "fetchedAt" = now() - ${age} * interval '1 day'
      WHERE "id" = ${catalogId}::uuid`;

  if (linked)
    await database.libraryEntry.create({
      data: { id: randomUUID(), ownerId: OWNER_ID, catalogId, document: {} },
    });
}

/** Answers as TMDB. A successful read refreshes the stored item, as the adapter does. */
function tmdb({
  rows = [],
  changed = [],
  read = () => null,
}: {
  rows?: TmdbDiscoverRow[];
  changed?: string[];
  read?: (id: string) => TmdbTitleResult | null;
} = {}) {
  const changes: TmdbChangesQuery[] = [];
  const reads: string[] = [];
  const api: TmdbImportApi = {
    discoverPage: async ({ kind, year, page }) => {
      const found = rows
        .filter((row) => row.id.startsWith(`${kind}/`) && row.year === year)
        .sort((first, second) => second.popularity - first.popularity);

      return {
        page,
        totalPages: Math.ceil(found.length / 20),
        rows: found.slice((page - 1) * 20, page * 20),
      };
    },
    changesPage: async (query) => {
      changes.push(query);
      const found = changed.filter((item) => item.startsWith(`${query.kind}/`));

      // One ID on each page, so the phase has several pages.
      return {
        page: query.page,
        totalPages: found.length,
        ids: found.slice(query.page - 1, query.page),
      };
    },
    readTitle: async (externalId) => {
      reads.push(externalId);
      const result = read(externalId);

      if (result) return result;

      await database.$executeRaw`
        UPDATE "CatalogItem" c SET "fetchedAt" = now()
        FROM "CatalogReference" r
        WHERE r."catalogId" = c."id" AND r."source" = ${TMDB_PROVIDER}
          AND r."externalId" = ${externalId}`;

      return {
        outcome: CatalogImportOutcome.Refreshed,
        entries: 0,
        popularity: null,
      } as unknown as TmdbTitleResult;
    },
  };

  return { api, changes, reads };
}

/** Builds the source and a runner of one instance with a daily growth number. */
function instance(api: TmdbImportApi, importDailyTitles = 4) {
  const environment = {
    ...validated,
    providers: {
      ...validated.providers,
      tmdb: { ...validated.providers.tmdb, requestsPerSecond: 1000, importDailyTitles },
    },
  };
  const source = new TmdbImportSource({ environment, database, identity, api });

  return { source, runner: new CatalogImportRunner(database, [source]) };
}

/** Starts a daily update as the scheduler does, runs it and returns the job. */
async function runDaily({ source, runner }: ReturnType<typeof instance>) {
  await insertImportJob(
    database,
    TMDB_PROVIDER,
    CatalogImportJobKind.DailyUpdate,
    await source.start(CatalogImportJobKind.DailyUpdate),
  );
  await runner.tick();

  return (await latestImportJob(database, TMDB_PROVIDER))!;
}

/** Continues a paused job in another instance. */
async function resume(api: TmdbImportApi) {
  await database.$executeRaw`
    UPDATE "CatalogImportJob" SET "runAfter" = now() WHERE "provider" = ${TMDB_PROVIDER}`;
  await instance(api).runner.tick();

  return (await latestImportJob(database, TMDB_PROVIDER))!;
}

/** Builds a TMDB failure. */
function failure(status: number, code: ApiErrorCode): ApiException {
  return new ApiException(status, code, 'TMDB failure');
}

/** Returns the queued titles of one state. */
async function queued(state: CatalogImportEntryState): Promise<string[]> {
  const rows = await database.catalogImportEntry.findMany({
    where: { source: TMDB_PROVIDER, state },
    orderBy: { externalId: 'asc' },
  });

  return rows.map((row) => row.externalId);
}

/** Removes the stored data of the tests. */
async function cleanUp(): Promise<void> {
  await database.catalogImportJob.deleteMany({ where: { provider: TMDB_PROVIDER } });
  await database.catalogImportEntry.deleteMany({ where: { source: TMDB_PROVIDER } });
  await database.catalogSyncState.deleteMany({ where: { key: { startsWith: 'tmdb-' } } });
  await database.libraryEntry.deleteMany({ where: { ownerId: OWNER_ID } });
  await database.catalogItem.deleteMany({
    where: { references: { some: { externalId: { contains: `/${FIRST_ID / 1e6}` } } } },
  });
  await database.providerRequestSlot.deleteMany({ where: { provider: TMDB_PROVIDER } });
}

beforeEach(async () => {
  await cleanUp();
  await database.user.upsert({
    where: { id: OWNER_ID },
    create: { id: OWNER_ID, googleSubject: OWNER_ID, library: { create: {} } },
    update: {},
  });
});

afterAll(async () => {
  await cleanUp();
  await database.user.deleteMany({ where: { id: OWNER_ID } });
  await database.$disconnect();
});

test('refreshes the changed titles of the catalog since the last run, at most 14 days', async () => {
  await store(id(1), { age: 1 });
  await store(id(2), { age: 1, linked: true });
  await store(id(3), { age: 1, missing: true });
  await database.$executeRaw`
    INSERT INTO "CatalogSyncState" ("key", "lastRunAt", "updatedAt")
    VALUES ('tmdb-changes', now() - interval '30 days', now())`;
  const { api, changes, reads } = tmdb({ changed: [id(1), id(2), id(3), id(4)] });

  expect((await runDaily(instance(api))).state).toBe(CatalogImportJobState.Succeeded);

  // Only catalog items are refreshed, the one of a library entry first.
  expect(reads).toEqual([id(2), id(1)]);
  const days = ({ startDate, endDate }: TmdbChangesQuery) =>
    (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000;
  expect(days(changes[0])).toBe(14);

  // The last run moved, so the next run starts today.
  changes.length = 0;
  await runDaily(instance(api));
  expect(days(changes[0])).toBe(0);
});

test('keeps the last run until the changes phase is complete', async () => {
  await store(id(1), { age: 1 });
  let limited = true;
  const { api, reads } = tmdb({
    changed: [id(1)],
    read: () => {
      if (limited) throw failure(429, ApiErrorCode.RateLimited);

      return null;
    },
  });
  const lastRun = async () =>
    (await database.catalogSyncState.findUnique({ where: { key: 'tmdb-changes' } }))?.lastRunAt;

  expect((await runDaily(instance(api))).state).toBe(CatalogImportJobState.Queued);
  expect(await lastRun()).toBeNull();

  limited = false;
  reads.length = 0;
  expect((await resume(api)).state).toBe(CatalogImportJobState.Succeeded);
  expect(reads).toEqual([id(1)]);
  expect(await lastRun()).not.toBeNull();
});

test('reads the due records: library titles, then never read ones, then the oldest', async () => {
  await store(id(1), { age: 151 });
  await store(id(2), { age: 200 });
  await store(id(3), { age: 149 });
  await store(id(4));
  await store(id(5), { age: 160, linked: true });
  await store(id(6), { age: 300, missing: true });
  await store(id(7), { category: Category.Anime });
  const { api, reads } = tmdb();

  expect((await runDaily(instance(api))).state).toBe(CatalogImportJobState.Succeeded);
  expect(reads).toEqual([id(5), id(4), id(2), id(1)]);
});

test('a failing record is read once in a run and does not block the others', async () => {
  await store(id(1), { age: 300 });
  await store(id(2), { age: 200 });
  await store(id(3), { age: 160 });
  const { api, reads } = tmdb({
    read: (externalId) => {
      if (externalId === id(1)) throw failure(502, ApiErrorCode.InvalidResponse);

      return externalId === id(2) ? { outcome: CatalogImportOutcome.UpstreamMissing } : null;
    },
  });

  expect(await runDaily(instance(api))).toMatchObject({
    state: CatalogImportJobState.Succeeded,
    counts: { failed: 1, upstreamMissing: 1, refreshed: 1 },
  });
  // The reader can request the failed title once more only through its check of TMDB.
  expect(reads.filter((externalId) => externalId === id(1))).toHaveLength(1);
  const kept = await database.catalogReference.findUnique({
    where: { source_externalId: { source: TMDB_PROVIDER, externalId: id(2) } },
    include: { catalog: true },
  });
  expect(kept?.catalog.upstreamMissing).toBe(true);

  reads.length = 0;
  await runDaily(instance(api));
  expect(reads).not.toContain(id(2));
});

test.each([
  ['the known title of the check', false],
  ['the known title and another one', true],
])('a broken title does not stop the daily update: %s', async (_name, second) => {
  const broken = second ? [id(1), id(2)] : [id(1)];
  await store(id(1), { age: 300 });

  if (second) await store(id(2), { age: 1 });

  // Both are in the queue. The most popular one is the changed title or the first known title.
  await database.catalogImportEntry.createMany({
    data: broken.map((externalId, index) => ({
      source: TMDB_PROVIDER,
      externalId,
      category: Category.Films,
      popularity: 100 - index,
      state: CatalogImportEntryState.Imported,
    })),
  });
  const { api } = tmdb({
    read: (externalId) => {
      if (broken.includes(externalId)) throw failure(503, ApiErrorCode.ProviderUnavailable);

      return null;
    },
  });

  expect(await runDaily(instance(api))).toMatchObject({
    state: CatalogImportJobState.Succeeded,
    counts: { failed: 1 },
  });
});

test('a stored title that TMDB now lists as anime stays and gets the anime mark', async () => {
  await store(id(1), { age: 1 });
  await store(id(2), { age: 1 });
  const { api } = tmdb({
    changed: [id(1), id(2)],
    read: (externalId) =>
      externalId === id(1) ? { outcome: CatalogImportOutcome.SkippedAnime } : null,
  });

  await runDaily(instance(api));

  const references = await database.catalogReference.findMany({
    where: { source: TMDB_PROVIDER, externalId: { in: [id(1), id(2)] } },
    select: { externalId: true, catalog: { select: { isAnime: true } } },
    orderBy: { externalId: 'asc' },
  });

  expect(references.map(({ catalog }) => catalog.isAnime)).toEqual([true, false]);
});

test('a batch of due titles never ends between two TMDB titles of one item', async () => {
  await store(id(1), { age: 200 });
  const { catalogId } = await database.catalogReference.findUniqueOrThrow({
    where: { source_externalId: { source: TMDB_PROVIDER, externalId: id(1) } },
  });
  await database.catalogReference.create({
    data: { source: TMDB_PROVIDER, externalId: id(2), catalogId },
  });
  const titles = await new TmdbDailyQueries(database).dueTitles(ageStart(TmdbAgeStage.Old), 1);

  expect(titles.map(({ externalId }) => externalId).sort()).toEqual([id(1), id(2)]);
});

test('an item with two TMDB titles is missing only when TMDB has none of them', async () => {
  await store(id(1), { age: 200 });
  const { catalogId } = await database.catalogReference.findUniqueOrThrow({
    where: { source_externalId: { source: TMDB_PROVIDER, externalId: id(1) } },
  });
  await database.catalogReference.create({
    data: { source: TMDB_PROVIDER, externalId: id(2), catalogId },
  });
  const isMissing = async () =>
    (await database.catalogItem.findUniqueOrThrow({ where: { id: catalogId } })).upstreamMissing;
  const makeOld = () =>
    database.$executeRaw`
      UPDATE "CatalogItem" SET "fetchedAt" = now() - interval '200 days'
      WHERE "id" = ${catalogId}::uuid`;
  const missing = new Set([id(1)]);
  const { api, reads } = tmdb({
    changed: [id(1), id(2)],
    read: (externalId) =>
      missing.has(externalId) ? { outcome: CatalogImportOutcome.UpstreamMissing } : null,
  });

  await runDaily(instance(api));
  expect(reads).toContain(id(1));
  expect(await isMissing()).toBe(false);

  // Neither the changes nor the age rule read the missing title again.
  reads.length = 0;
  await makeOld();
  await runDaily(instance(api));
  expect(new Set(reads)).toEqual(new Set([id(2)]));
  expect(await isMissing()).toBe(false);

  missing.add(id(2));
  await runDaily(instance(api));
  expect(await isMissing()).toBe(true);

  reads.length = 0;
  await makeOld();
  await runDaily(instance(api));
  expect(reads).toEqual([]);
});

test('a waiting title becomes a new release, and other titles keep their state', async () => {
  const rows = [
    { id: id(1), popularity: 3, year: CURRENT_YEAR },
    { id: id(2), popularity: 2, year: CURRENT_YEAR },
  ];
  const films = older('movie', 10, [90, 80, 70, 60]);
  await database.catalogImportEntry.createMany({
    data: [CatalogImportEntryState.Pending, CatalogImportEntryState.Skipped].map(
      (state, index) => ({
        source: TMDB_PROVIDER,
        externalId: rows[index].id,
        category: Category.Films,
        popularity: 1,
        state,
      }),
    ),
  });
  const { api, reads } = tmdb({ rows: [...rows, ...films] });

  await runDaily(instance(api));

  // The new release comes first and does not reduce the 3 films of the day.
  expect(reads).toEqual([rows[0].id, films[0].id, films[1].id, films[2].id]);
  expect(await queued(CatalogImportEntryState.Skipped)).toEqual([rows[1].id]);
});

/** Titles of a year that only the growth reads. */
function older(kind: string, first: number, popularity: number[]): TmdbDiscoverRow[] {
  return popularity.map((value, index) => ({
    id: id(first + index, kind),
    popularity: value,
    year: 2000,
  }));
}

test('reads the new releases, then adds three films for each series', async () => {
  const releases = [
    { id: id(1), popularity: 3, year: CURRENT_YEAR },
    { id: id(2), popularity: 2, year: CURRENT_YEAR - 1 },
  ];
  const films = older('movie', 10, [90, 80, 70, 60, 50]);
  const series = older('tv', 20, [40, 30, 20]);
  // A library entry links the least popular film, which has no TMDB record in the queue yet.
  await store(films[4].id, { linked: true, age: 1 });
  const { api, reads } = tmdb({ rows: [...releases, ...films, ...series] });

  const job = await runDaily(instance(api, 8));

  expect(job.state).toBe(CatalogImportJobState.Succeeded);
  // The new releases do not reduce the 6 films and 2 series of the day.
  expect(reads.slice(0, 2)).toEqual([releases[0].id, releases[1].id]);
  expect(reads.slice(2)).toEqual(
    [films[4], films[0], films[1], films[2], films[3], series[0], series[1]].map((row) => row.id),
  );
  expect(await queued(CatalogImportEntryState.Pending)).toEqual([series[2].id]);
});

test('the growth puts library titles first and keeps the ratio when one kind ends', async () => {
  const films = older('movie', 10, [90, 80, 70, 60, 50]);
  await store(films[4].id, { linked: true, age: 1 });
  const { api, reads } = tmdb({ rows: films });

  await runDaily(instance(api));

  // 3 films of the 4 daily titles. No series is left, and films do not take its place.
  expect(reads).toEqual([films[4].id, films[0].id, films[1].id]);
});

test('continues the growth after a pause without reading or counting a title again', async () => {
  const films = older('movie', 10, [90, 80, 70, 60, 50]);
  const series = older('tv', 20, [40, 30]);
  let limited = true;
  const { api, reads } = tmdb({
    rows: [...films, ...series],
    read: (externalId) => {
      if (limited && externalId !== films[0].id) throw failure(429, ApiErrorCode.RateLimited);

      return null;
    },
  });

  expect((await runDaily(instance(api))).state).toBe(CatalogImportJobState.Queued);

  limited = false;
  reads.length = 0;
  expect((await resume(api)).state).toBe(CatalogImportJobState.Succeeded);
  expect(reads).toEqual([films[1].id, films[2].id, series[0].id]);
  expect(await queued(CatalogImportEntryState.Imported)).toEqual(
    [films[0].id, films[1].id, films[2].id, series[0].id].sort(),
  );
});

test('the schedule keeps the daily update after a failed one', async () => {
  const { source } = instance(tmdb().api);

  expect(await source.scheduledKind()).toBeNull();
  await database.$executeRaw`
    INSERT INTO "CatalogImportJob" ("id", "provider", "kind", "state", "progress")
    VALUES (${randomUUID()}::uuid, ${TMDB_PROVIDER}, ${CatalogImportJobKind.Full},
        ${CatalogImportJobState.Succeeded}, '{}'),
      (${randomUUID()}::uuid, ${TMDB_PROVIDER}, ${CatalogImportJobKind.DailyUpdate},
        ${CatalogImportJobState.Failed}, '{}')`;
  expect(await source.scheduledKind()).toBe(CatalogImportJobKind.DailyUpdate);
});
