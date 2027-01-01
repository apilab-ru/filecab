import {
  CatalogImportOutcome,
  Category,
  Granularity,
  QuickMarkingJobKind,
  QuickMarkingJobState,
  QuickMarkingOutcome,
} from '@filecab/contracts';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest';
import {
  TMDB_PROVIDER,
  type TmdbTitleResult,
  type TmdbVotesQuery,
  TmdbKind,
} from '../catalog/tmdb.models';
import { validateEnvironment } from '../config/environment';
import { createDatabaseClient } from '../database/client';
import { QuickMarkingJobDispatcher } from '../mark-queue/quick-marking-job-dispatcher';
import { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import { CatalogImportEntryState } from './models/catalog-import-entry-state';
import { QuickMarkingTmdbBefore1980Job } from './quick-marking-tmdb-before-1980';
import type { QuickMarkingTmdbContext } from './quick-marking-tmdb-context';
import { QuickMarkingTmdbDetailsJob } from './quick-marking-tmdb-details';
import { QuickMarkingTmdbVotesJob } from './quick-marking-tmdb-votes';
import { TmdbImportQueue } from './tmdb-import-queue';

const environment = validateEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
  CATALOG_POSTER_DIR: process.env.TMPDIR ?? '/tmp',
});

const database = createDatabaseClient(environment.databaseUrl);

const store = new QuickMarkingJobStore(database);

/** Removes the stored data of the tests. */
async function cleanUp(): Promise<void> {
  await database.quickMarkingJob.deleteMany();
  await database.catalogImportEntry.deleteMany({ where: { source: TMDB_PROVIDER } });
  await database.catalogItem.deleteMany({
    where: { references: { some: { source: TMDB_PROVIDER } } },
  });
}

beforeEach(cleanUp);
afterEach(cleanUp);
afterAll(() => database.$disconnect());

/** Stores a catalog item with a TMDB reference. */
async function item(externalId: string, data: { tmdbVotes?: number; year?: number } = {}) {
  const id = randomUUID();
  await database.catalogItem.create({
    data: {
      id,
      category: Category.Films,
      granularity: Granularity.Film,
      snapshot: {},
      year: 2001,
      ...data,
      references: { create: { source: TMDB_PROVIDER, externalId } },
    },
  });

  return id;
}

/** Builds a stubbed TMDB that gives each discover query one page. */
function stub(rows: (query: TmdbVotesQuery) => Array<{ id: string; tmdbVotes: number }>) {
  const reads: string[] = [];
  const context: QuickMarkingTmdbContext = {
    store,
    database,
    perSecond: 1000,
    api: {
      votesPage: async (query) => ({
        page: 1,
        totalPages: 1,
        rows: rows(query).map((row) => ({ ...row, popularity: 1, year: 1970 })),
      }),
      readTitle: async (id) => {
        reads.push(id);

        return {
          outcome: CatalogImportOutcome.Refreshed,
          entries: 0,
          popularity: null,
        } as unknown as TmdbTitleResult;
      },
    },
  };

  return { context, reads };
}

/** Claims a new job and runs it. */
async function run(runner: {
  job: QuickMarkingTmdbVotesJob['job'] | QuickMarkingTmdbDetailsJob['job'] | string;
  run(jobId: string, signal: AbortSignal): Promise<void>;
}) {
  const job = runner.job as QuickMarkingTmdbVotesJob['job'];
  await store.create(job);
  const claimed = (await store.claim(job))!;
  await runner.run(claimed.job.id, new AbortController().signal);

  return (await store.latest(job))!;
}

test('the vote pass stores the vote counts of stored titles only', async () => {
  const id = await item('movie/990000001');
  const { context } = stub(() => [
    { id: 'movie/990000001', tmdbVotes: 42 },
    { id: 'movie/990000002', tmdbVotes: 7 },
  ]);

  const job = await run(new QuickMarkingTmdbVotesJob(context));

  expect((await database.catalogItem.findUnique({ where: { id } }))?.tmdbVotes).toBe(42);
  expect(await database.catalogImportEntry.count({ where: { source: TMDB_PROVIDER } })).toBe(0);
  expect(job.counts).toMatchObject({
    [QuickMarkingOutcome.Updated]: 1,
    [QuickMarkingOutcome.Requests]: 1,
  });
});

test('the detail pass reads the titles that the queue build ranks, most viewed first', async () => {
  await item('movie/990000001', { tmdbVotes: 10 });
  await item('movie/990000002', { tmdbVotes: 500 });
  await item('movie/990000003', { tmdbVotes: 90 });
  await item('movie/990000004');
  const { context, reads } = stub(() => []);

  const job = await run(new QuickMarkingTmdbDetailsJob(context));

  // The title without votes has no rank.
  expect(reads).toEqual(['movie/990000002', 'movie/990000003', 'movie/990000001']);
  expect(job.counts).toMatchObject({ [QuickMarkingOutcome.Updated]: 3 });
});

test('the import before 1980 reads titles outside the import limits', async () => {
  const { context, reads } = stub(({ kind, originalLanguage }) =>
    kind === TmdbKind.Movie && !originalLanguage ? [{ id: 'movie/990000009', tmdbVotes: 200 }] : [],
  );

  await run(new QuickMarkingTmdbBefore1980Job(context));

  expect(reads).toEqual(['movie/990000009']);
  const entry = await database.catalogImportEntry.findFirst({
    where: { externalId: 'movie/990000009' },
  });
  expect(entry).toMatchObject({ outsideLimits: true, state: CatalogImportEntryState.Imported });
  const queue = new TmdbImportQueue(database);
  expect(await queue.count(Category.Films, CatalogImportEntryState.Imported)).toBe(0);
});

test('a job that was queued while TMDB is off fails at once', async () => {
  const runner = new QuickMarkingTmdbVotesJob({ store, database, api: null, perSecond: 1 });
  await store.create(QuickMarkingJobKind.TmdbVotes);

  await new QuickMarkingJobDispatcher(store, [runner]).tick();

  expect(await store.latest(QuickMarkingJobKind.TmdbVotes)).toMatchObject({
    state: QuickMarkingJobState.Failed,
    error: 'TMDB is not enabled',
    pauses: 0,
  });
});
