import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import {
  CatalogImportJobKind,
  CatalogImportJobState,
  CatalogImportOutcome,
  CatalogImportPhase,
  Category,
  emptySnapshot,
  Granularity,
  Locale,
  type Snapshot,
} from '@filecab/contracts';
import { CatalogGenreResolver } from '../catalog/catalog-genre-resolver';
import { CatalogIdentityService } from '../catalog/catalog-identity.service';
import { validateEnvironment } from '../config/environment';
import { createDatabaseClient } from '../database/client';
import type { LibraryMutationService } from '../library/mutation.service';
import { ImportStepResult, type ImportJobContext, type ImportStep } from './model-import-source';
import { SmotretImportSource } from './smotret-import-source';

const environment = validateEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
  EXTENSION_ORIGINS: `chrome-extension://${'a'.repeat(32)}`,
  SMOTRET_ENABLED: 'true',
  SMOTRET_IMPORT_ENABLED: 'true',
});
const database = createDatabaseClient(environment.databaseUrl);
const identity = new CatalogIdentityService(database, new CatalogGenreResolver(database));
const listFixture = JSON.parse(
  readFileSync(resolve(__dirname, '../catalog/fixtures/smotret/series-list-after-id.json'), 'utf8'),
) as { data: Array<{ id: number }> };
const fixtureIds = listFixture.data.map((series) => series.id);
const largestFixtureId = Math.max(...fixtureIds);

/** Returns a JSON response of the Smotret API. */
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ data }), { status });
}

/** Creates a source whose provider answers from a function of the requested URL. */
function source(answer: (url: URL) => Response) {
  const requests: URL[] = [];
  const refreshCatalogEntries = vi.fn(async () => 0);
  const smotret = new SmotretImportSource({
    environment,
    database,
    identity,
    mutations: { refreshCatalogEntries } as unknown as LibraryMutationService,
    fetcher: async (input) => {
      const url = new URL(String(input));
      requests.push(url);

      return answer(url);
    },
  });

  return { smotret, requests };
}

/** Creates a claimed job at a position. */
async function job(
  smotret: SmotretImportSource,
  kind = CatalogImportJobKind.Full,
): Promise<ImportJobContext> {
  return { jobId: randomUUID(), kind, ...(await smotret.start(kind)) };
}

/** Runs one step and returns it with the job at the saved position. */
async function step(
  smotret: SmotretImportSource,
  current: ImportJobContext,
): Promise<{ result: ImportStep; next: ImportJobContext }> {
  const result = await smotret.step(current, new AbortController().signal, async () => true);
  const { phase, cursor, progress } = result;

  return { result, next: { ...current, phase, cursor, progress } };
}

/** Orders the stored jobs: inserts in a row can get the same millisecond. */
let finishedJobs = 0;

/** Stores a finished import job, as the runner leaves it. */
async function finishedJob(state: CatalogImportJobState, largest: number): Promise<void> {
  await database.catalogImportJob.create({
    data: {
      id: randomUUID(),
      provider: 'smotret',
      kind: CatalogImportJobKind.Full,
      state,
      progress: { from: 0, largest },
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, (finishedJobs += 1))),
    },
  });
}

/** Returns the stored snapshot and other names of a Smotret series. */
async function stored(id: number) {
  const reference = await database.catalogReference.findUnique({
    where: { source_externalId: { source: 'smotret', externalId: String(id) } },
    include: { catalog: true },
  });

  return reference
    ? {
        snapshot: reference.catalog.snapshot as unknown as Snapshot,
        names: reference.catalog.alternativeTitles,
      }
    : null;
}

beforeEach(async () => {
  // Without their references, older test items are not series of the provider.
  await database.catalogImportJob.deleteMany({ where: { provider: 'smotret' } });
  await database.catalogReference.deleteMany({
    where: { source: { in: ['smotret', 'myanimelist', 'shikimori'] } },
  });
});

afterAll(async () => {
  await database.$disconnect();
});

test('the list continues after the largest received ID until an empty page', async () => {
  const { smotret, requests } = source((url) =>
    json(url.searchParams.get('afterId') === '0' ? listFixture.data : []),
  );
  const first = await step(smotret, await job(smotret));

  expect(first.result).toMatchObject({
    result: ImportStepResult.Continue,
    cursor: String(largestFixtureId),
    counts: { [CatalogImportOutcome.Created]: fixtureIds.length },
  });
  expect(Object.fromEntries(requests[0].searchParams)).toMatchObject({
    afterId: '0',
    order: 'id',
    limit: '1000',
  });

  // A new instance continues from the saved position, as after a restart.
  const restarted = source(() => json([]));
  const second = await step(restarted.smotret, first.next);

  expect(restarted.requests[0].searchParams.get('afterId')).toBe(String(largestFixtureId));
  expect(second.result).toMatchObject({ phase: CatalogImportPhase.Detail, cursor: '0' });
});

test.each([
  [403, 'denied'],
  [429, 'rate limit'],
])('HTTP %i stops the job after one request', async (status, reason) => {
  const { smotret, requests } = source(() => json([], status));
  const current = await job(smotret);
  const { result } = await step(smotret, current);

  expect(result).toMatchObject({ result: ImportStepResult.Stop, cursor: current.cursor });
  expect(result.error).toContain(reason);
  expect(requests).toHaveLength(1);
});

test('an outage pauses a bounded number of times, then stops', async () => {
  const { smotret } = source(() => json([], 503));
  let current = await job(smotret);
  const results: ImportStepResult[] = [];

  while (results.at(-1) !== ImportStepResult.Stop && results.length < 20) {
    const { result, next } = await step(smotret, current);
    results.push(result.result);
    current = next;
  }

  expect(results).toEqual([...Array(8).fill(ImportStepResult.Pause), ImportStepResult.Stop]);
}, 30_000);

test('a bad record fails only that record', async () => {
  const { smotret } = source(() =>
    json([
      { id: 1, titles: { en: 'First' } },
      { id: 2, titles: 'broken' },
      { id: 3, titles: { en: 'Third' } },
    ]),
  );
  const { result } = await step(smotret, await job(smotret));

  expect(result).toMatchObject({
    result: ImportStepResult.Continue,
    cursor: '3',
    counts: { [CatalogImportOutcome.Created]: 2, [CatalogImportOutcome.Failed]: 1 },
  });
  expect(await stored(2)).toBeNull();
});

test('a series that the database refuses fails only that series', async () => {
  const { smotret } = source(() =>
    json([
      { id: 1, titles: { en: 'Bad \u0000 title' } },
      { id: 2, titles: { en: 'Too late' }, year: 3_000_000_000 },
      { id: 3, titles: { en: 'Good' } },
    ]),
  );
  const { result } = await step(smotret, await job(smotret));

  expect(result).toMatchObject({
    result: ImportStepResult.Continue,
    cursor: '3',
    counts: { [CatalogImportOutcome.Created]: 1, [CatalogImportOutcome.Failed]: 2 },
  });
});

test('a list page without a usable series stops the job before the cursor moves', async () => {
  const { smotret } = source(() =>
    json(Array.from({ length: 10 }, (_value, index) => ({ id: index + 1, titles: 'changed' }))),
  );
  const current = await job(smotret);
  const { result } = await step(smotret, current);

  expect(result).toMatchObject({
    result: ImportStepResult.Stop,
    cursor: current.cursor,
    progress: current.progress,
  });
});

test('a small page of only bad rows counts them and moves the cursor', async () => {
  const { smotret } = source(() => json([{ id: 7, titles: 'broken' }]));
  const { result } = await step(smotret, await job(smotret));

  expect(result).toMatchObject({
    result: ImportStepResult.Continue,
    cursor: '7',
    counts: { [CatalogImportOutcome.Failed]: 1 },
  });
});

test('many failed details in a row stop the job, and a good one restarts the count', async () => {
  const ids = Array.from({ length: 41 }, (_value, index) => index + 1);

  for (const id of ids)
    await identity.observe(Category.Anime, Granularity.Series, {
      ...emptySnapshot(),
      titles: { en: `Series ${id}` },
      references: [{ source: 'smotret', id: String(id) }],
    });

  const { smotret, requests } = source((url) => {
    const id = Number(url.pathname.split('/').at(-1));

    return json(id === 20 ? { id, type: 'tv', titles: { en: `Series ${id}` } } : 'changed');
  });
  let current: ImportJobContext = {
    ...(await job(smotret)),
    phase: CatalogImportPhase.Detail,
    cursor: '0',
  };
  let result: ImportStep;

  do ({ result, next: current } = await step(smotret, current));
  while (result.result === ImportStepResult.Continue && requests.length < ids.length);

  // Series 20 reads well, so the 20 failures in a row are those of series 21 to 40.
  expect(result.result).toBe(ImportStepResult.Stop);
  expect(requests).toHaveLength(40);
}, 90_000);

test('a repeated import keeps the read time of an unchanged rating', async () => {
  const answer = () =>
    json([{ id: 1, titles: { en: 'Rated' }, myAnimeListId: 5, myAnimeListScore: 7.5 }]);
  const first = source(answer);
  await step(first.smotret, await job(first.smotret));
  const before = await stored(1);

  const second = source(answer);
  await step(second.smotret, await job(second.smotret));

  expect((await stored(1))?.snapshot).toEqual(before?.snapshot);
});

test('a page that does not pass the cursor stops the job', async () => {
  const { smotret } = source(() => json([{ id: 5 }]));
  const current = await job(smotret);
  const { result } = await step(smotret, { ...current, cursor: '5' });

  expect(result.result).toBe(ImportStepResult.Stop);
});

test('the detail phase reads incomplete series, and the list keeps their details', async () => {
  await identity.observe(
    Category.Anime,
    Granularity.Series,
    {
      ...emptySnapshot(),
      titles: { en: 'Wiki only' },
      descriptions: { [Locale.En]: 'From Wikipedia' },
      descriptionSources: { en: { source: 'wikipedia', url: 'https://en.wikipedia.org/wiki/X' } },
      availableEpisodeCount: 1,
      references: [{ source: 'smotret', id: '1' }],
    } as Snapshot,
    ['Stored name'],
  );
  const listed = [
    { id: 1, type: 'tv', titles: { en: 'Wiki only' }, allTitles: ['Listed name'] },
    { id: 2, type: 'tv', titles: { en: 'Second' } },
  ];
  const answer = (url: URL) => {
    if (url.pathname === '/api/series')
      return json(url.searchParams.get('afterId') === '0' ? listed : []);

    const row = listed[Number(url.pathname.split('/').at(-1)) - 1];

    return json({
      ...row,
      descriptions: [{ source: 'World Art', value: 'Описание' }],
      episodes: [{ id: 10, episodeType: 'tv' }],
    });
  };
  const { smotret, requests } = source(answer);
  let current = await job(smotret);
  let done = false;

  while (!done) {
    const { result, next } = await step(smotret, current);
    done = result.result === ImportStepResult.Done;
    current = next;
  }

  expect(requests.slice(2).map((url) => url.pathname)).toEqual(['/api/series/1', '/api/series/2']);

  // The next import lists the same series again.
  const again = source(answer);
  await step(again.smotret, await job(again.smotret));

  const first = await stored(1);
  expect(first?.snapshot.descriptions).toEqual({ en: 'From Wikipedia', ru: 'Описание' });
  expect(first?.snapshot.availableEpisodeCount).toBe(1);
  expect(first?.names).toEqual(expect.arrayContaining(['Stored name', 'Listed name']));
});

test('a restart continues the saved batch of details without a new selection', async () => {
  const observe = (id: number) =>
    identity.observe(Category.Anime, Granularity.Series, {
      ...emptySnapshot(),
      titles: { en: `Series ${id}` },
      references: [{ source: 'smotret', id: String(id) }],
    });
  await observe(1);
  await observe(3);
  await observe(4);

  const answer = (url: URL) => json({ id: Number(url.pathname.split('/').at(-1)) });
  const first = source(answer);
  const { next } = await step(first.smotret, {
    ...(await job(first.smotret)),
    phase: CatalogImportPhase.Detail,
  });
  // The saved position is JSON. An outage of the next request must keep the same series.
  const paused = await step(
    source(() => json([], 503)).smotret,
    JSON.parse(JSON.stringify(next)) as ImportJobContext,
  );
  expect(paused.result.result).toBe(ImportStepResult.Pause);

  // This series is not in the saved batch, so the job selects it after the batch or not at all.
  await observe(2);
  await observe(5);
  const restarted = source(answer);
  let current = paused.next;
  let done = false;

  while (!done) {
    const { result, next: position } = await step(restarted.smotret, current);
    done = result.result === ImportStepResult.Done;
    current = position;
  }

  expect(first.requests.map((url) => url.pathname)).toEqual(['/api/series/1']);
  expect(restarted.requests.map((url) => url.pathname)).toEqual([
    '/api/series/3',
    '/api/series/4',
    '/api/series/5',
  ]);
}, 30_000);

test('new series start after the last complete import and read only their details', async () => {
  await identity.observe(Category.Anime, Granularity.Series, {
    ...emptySnapshot(),
    titles: { en: 'Old incomplete' },
    references: [{ source: 'smotret', id: '10' }],
  });
  await finishedJob(CatalogImportJobState.Succeeded, 40);
  const { smotret, requests } = source((url) => {
    if (url.pathname !== '/api/series') return json({ id: 41, titles: { en: 'New' } });

    return json(url.searchParams.get('afterId') === '40' ? [{ id: 41 }] : []);
  });

  expect(await smotret.scheduledKind()).toBe(CatalogImportJobKind.NewSeries);

  let current = await job(smotret, CatalogImportJobKind.NewSeries);
  let done = false;

  while (!done) {
    const { result, next } = await step(smotret, current);
    done = result.result === ImportStepResult.Done;
    current = next;
  }

  expect(requests.map((url) => url.searchParams.get('afterId') ?? url.pathname)).toEqual([
    '40',
    '41',
    '/api/series/41',
  ]);
  expect(current.progress).toMatchObject({ largest: 41 });
});

test('the schedule starts nothing after a stopped job until an import is complete', async () => {
  const { smotret } = source(() => json([]));

  expect(await smotret.scheduledKind()).toBeNull();

  await finishedJob(CatalogImportJobState.Succeeded, 40);
  await finishedJob(CatalogImportJobState.Failed, 45);

  expect(await smotret.scheduledKind()).toBeNull();

  await finishedJob(CatalogImportJobState.Succeeded, 50);

  expect(await smotret.scheduledKind()).toBe(CatalogImportJobKind.NewSeries);
});
