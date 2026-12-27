import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  Category,
  CatalogEnrichmentJobState,
  CatalogEnrichmentOutcome,
  DescriptionSourceKey,
  emptySnapshot,
  Granularity,
  type CatalogRecord,
  type ServerEntry,
  type Snapshot,
} from '@filecab/contracts';
import { AuthService } from '../auth/auth.service';
import { CatalogGenreResolver } from '../catalog/catalog-genre-resolver';
import { CatalogIdentityService } from '../catalog/catalog-identity.service';
import { validateEnvironment } from '../config/environment';
import { createApiApplication } from '../http/application';
import { LibraryMutationService } from '../library/mutation.service';
import { CatalogEnrichmentRunner } from './catalog-enrichment-runner';
import { claimEnrichmentJob, type EnrichmentJobLease } from './enrichment-job-lease';
import { WikidataClient } from './wikidata-client';
import { WikipediaClient } from './wikipedia-client';

const environment = validateEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
  EXTENSION_ORIGINS: `chrome-extension://${'a'.repeat(32)}`,
  GOOGLE_ENABLED: 'false',
  SESSION_SECRET: Buffer.alloc(32, 43).toString('base64'),
  SMOTRET_ENABLED: 'false',
  KINOPOISK_ENABLED: 'false',
  SHIKIMORI_ENABLED: 'false',
});
const article = JSON.parse(
  readFileSync(
    resolve(__dirname, '../catalog/fixtures/wikipedia/summary-attack-on-titan.json'),
    'utf8',
  ),
) as { wikibase_item: string; extract: string };
const articleUrl = 'https://en.wikipedia.org/wiki/Attack_on_Titan';
const catalogIds: string[] = [];
const ownerId = randomUUID();

let app: NestExpressApplication;
let auth: AuthService;
let identity: CatalogIdentityService;
let mutations: LibraryMutationService;

/** Stores a Smotret series with a MyAnimeList reference, as a search would. */
async function storedSeries(
  values: Partial<Snapshot> = {},
): Promise<{ malId: number; seriesId: string; record: CatalogRecord }> {
  const malId = Math.floor(Math.random() * 1e9) + 1;
  const seriesId = String(malId);
  const record = await identity.observe(Category.Anime, Granularity.Series, {
    ...emptySnapshot(),
    titles: { ru: 'Атака титанов' },
    descriptions: { ru: 'Описание' },
    references: [
      { source: 'smotret', id: seriesId },
      { source: 'myanimelist', id: String(malId) },
    ],
    ...values,
  });
  catalogIds.push(record.catalogId);

  return { malId, seriesId, record };
}

/** Builds a SPARQL response with one row for each item of a MyAnimeList ID. */
function sparql(rows: Array<[malId: number, itemId: string, url?: string]>): Response {
  return Response.json({
    results: {
      bindings: rows.map(([malId, itemId, url]) => ({
        mal: { value: String(malId) },
        item: { value: `http://www.wikidata.org/entity/${itemId}` },
        ...(url ? { article: { value: url } } : {}),
      })),
    },
  });
}

/** Creates a runner whose clients answer from two functions, without pauses. */
function runner(wikidata: () => Response, wikipedia: () => Response) {
  return new CatalogEnrichmentRunner(
    auth.database,
    new WikidataClient(environment.catalog.budgets, async () => wikidata()),
    new WikipediaClient(environment.catalog.budgets, async () => wikipedia()),
    mutations,
    null,
    { wikidataMs: 0, wikipediaMs: 0 },
  );
}

/** Reads the stored snapshot of a catalog item. */
async function snapshotOf(id: string): Promise<Snapshot> {
  const item = await auth.database.catalogItem.findUniqueOrThrow({ where: { id } });

  return item.snapshot as unknown as Snapshot;
}

beforeAll(async () => {
  app = await createApiApplication(environment, {
    diagnostic: () => {},
    listSync: { adapters: [], pollMs: null },
    catalogMatch: { pollMs: null },
    catalogRefresh: { pollMs: null },
    catalogModules: { enrichment: { pollMs: null } },
  });
  await app.init();
  auth = app.get(AuthService);
  mutations = app.get(LibraryMutationService);
  identity = new CatalogIdentityService(auth.database, new CatalogGenreResolver(auth.database));
  await auth.database.user.create({ data: { id: ownerId, googleSubject: `enrich-${ownerId}` } });
  await auth.database.userLibrary.create({ data: { ownerId } });
});

beforeEach(async () => {
  await auth.database.catalogEnrichmentJob.deleteMany();
  await auth.database.libraryEntry.deleteMany({ where: { ownerId } });
  await auth.database.catalogItem.deleteMany({ where: { id: { in: catalogIds } } });
});

afterAll(async () => {
  if (auth) {
    await auth.database.catalogEnrichmentJob.deleteMany();
    await auth.database.user.deleteMany({ where: { id: ownerId } });
    await auth.database.catalogItem.deleteMany({ where: { id: { in: catalogIds } } });
  }

  await app?.close();
});

test('an article of the MAL ID gives the en description, and a Smotret refresh keeps it', async () => {
  const series = await storedSeries();
  const entry: ServerEntry = await mutations.create(ownerId, {
    category: Category.Anime,
    entryId: randomUUID(),
    catalogId: series.record.catalogId,
    fields: {},
    snapshot: series.record.snapshot,
  });
  const jobs = runner(
    () => sparql([[series.malId, article.wikibase_item, articleUrl]]),
    () => Response.json(article),
  );

  await jobs.start();
  await jobs.tick();

  const { job } = await jobs.status();
  expect(job).toMatchObject({ state: CatalogEnrichmentJobState.Succeeded, entries: 1 });
  expect(job!.counts[CatalogEnrichmentOutcome.Enriched]).toBe(1);
  const published = await mutations.get(ownerId, entry.entryId);
  expect(published.snapshot.descriptions).toEqual({ ru: 'Описание', en: article.extract });
  expect(published.snapshot.descriptionSources?.en).toEqual({
    source: DescriptionSourceKey.Wikipedia,
    url: articleUrl,
  });

  await identity.observe(Category.Anime, Granularity.Series, {
    ...emptySnapshot(),
    descriptions: { ru: 'Новое', en: 'Smotret text' },
    references: [{ source: 'smotret', id: series.seriesId }],
  });

  expect((await snapshotOf(series.record.catalogId)).descriptions).toEqual({
    ru: 'Новое',
    en: article.extract,
  });
});

test.each([
  ['the MAL ID has no item', () => []],
  ['the item has no article', (malId: number) => [[malId, article.wikibase_item]]],
  [
    'the article belongs to a franchise item',
    (malId: number) => [[malId, 'Q22126305', articleUrl]],
  ],
  [
    'the MAL ID has two items',
    (malId: number) => [
      [malId, article.wikibase_item, articleUrl],
      [malId, 'Q47388290'],
    ],
  ],
] as const)('no description when %s', async (_name, rows) => {
  const series = await storedSeries();
  const jobs = runner(
    () => sparql(rows(series.malId) as unknown as Array<[number, string, string?]>),
    () => Response.json(article),
  );

  await jobs.start();
  await jobs.tick();

  expect((await jobs.status()).job!.counts[CatalogEnrichmentOutcome.NotFound]).toBe(1);
  expect((await snapshotOf(series.record.catalogId)).descriptions).toEqual({ ru: 'Описание' });
});

test('a rate limit pauses the job, and another runner continues after a restart', async () => {
  const first = await storedSeries();
  const second = await storedSeries();
  const rows = () =>
    sparql([
      [first.malId, article.wikibase_item, articleUrl],
      [second.malId, article.wikibase_item, articleUrl],
    ]);
  let requests = 0;
  const interrupted = runner(rows, () =>
    ++requests === 1 ? Response.json(article) : new Response('', { status: 429 }),
  );

  await interrupted.start();
  await interrupted.tick();

  const paused = (await interrupted.status()).job!;
  expect(paused.state).toBe(CatalogEnrichmentJobState.Queued);
  expect(paused.resumeAt).not.toBeNull();
  expect(paused.counts[CatalogEnrichmentOutcome.Enriched]).toBe(1);

  // The restarted instance takes the job over when its wait ends.
  await auth.database.catalogEnrichmentJob.updateMany({ data: { runAfter: new Date(0) } });
  let resumedRequests = 0;
  const resumed = runner(rows, () => {
    resumedRequests += 1;

    return Response.json(article);
  });

  await resumed.tick();

  const done = (await resumed.status()).job!;
  expect(done).toMatchObject({ jobId: paused.jobId, state: CatalogEnrichmentJobState.Succeeded });
  expect(done.counts[CatalogEnrichmentOutcome.Enriched]).toBe(2);
  expect(resumedRequests).toBe(1);
});

test('an unexpected error of one series fails only that series', async () => {
  const series = [await storedSeries(), await storedSeries()];
  let publications = 0;
  const jobs = new CatalogEnrichmentRunner(
    auth.database,
    new WikidataClient(environment.catalog.budgets, async () =>
      sparql(series.map(({ malId }) => [malId, article.wikibase_item, articleUrl])),
    ),
    new WikipediaClient(environment.catalog.budgets, async () => Response.json(article)),
    {
      refreshCatalogEntries: async () => {
        if (++publications === 1) throw new Error('Broken entry');

        return 0;
      },
    } as unknown as LibraryMutationService,
    null,
    { wikidataMs: 0, wikipediaMs: 0 },
  );

  await jobs.start();
  await jobs.tick();

  const { job } = await jobs.status();
  expect(job!.state).toBe(CatalogEnrichmentJobState.Succeeded);
  expect(job!.counts).toEqual({
    [CatalogEnrichmentOutcome.Failed]: 1,
    [CatalogEnrichmentOutcome.Enriched]: 1,
  });
});

test('a repeated unexpected error fails the job after 5 attempts', async () => {
  await storedSeries();
  const jobs = new CatalogEnrichmentRunner(
    auth.database,
    {
      matches: async () => {
        throw new Error('Broken lookup');
      },
    } as unknown as WikidataClient,
    new WikipediaClient(environment.catalog.budgets, async () => Response.json(article)),
    mutations,
    null,
    { wikidataMs: 0, wikipediaMs: 0 },
  );
  await jobs.start();

  for (let attempt = 1; attempt < 5; attempt += 1) {
    await jobs.tick();

    const waiting = (await jobs.status()).job!;
    expect(waiting.state).toBe(CatalogEnrichmentJobState.Queued);
    expect(waiting.resumeAt).not.toBeNull();
    await auth.database.catalogEnrichmentJob.updateMany({ data: { runAfter: new Date(0) } });
  }

  await jobs.tick();

  expect((await jobs.status()).job!.state).toBe(CatalogEnrichmentJobState.Failed);
});

test('a worker that lost its claim does not overwrite the new owner', async () => {
  const series = [await storedSeries(), await storedSeries()];
  let owner: EnrichmentJobLease | null = null;
  let requests = 0;
  const fetchSummary = async () => {
    requests += 1;
    // The lock expires during the request, and another instance takes the job.
    await auth.database.catalogEnrichmentJob.updateMany({ data: { lockedUntil: new Date(0) } });
    owner = (await claimEnrichmentJob(auth.database))?.lease ?? null;

    return Response.json(article);
  };
  const stalled = new CatalogEnrichmentRunner(
    auth.database,
    new WikidataClient(environment.catalog.budgets, async () =>
      sparql(series.map(({ malId }) => [malId, article.wikibase_item, articleUrl])),
    ),
    new WikipediaClient(environment.catalog.budgets, fetchSummary),
    mutations,
    null,
    { wikidataMs: 0, wikipediaMs: 0 },
  );

  await stalled.start();
  await stalled.tick();

  const { job } = await stalled.status();
  expect(job).toMatchObject({ state: CatalogEnrichmentJobState.Running, counts: {}, entries: 0 });
  expect(requests).toBe(1);
  await expect(owner!.renew()).resolves.toBe(true);
});

test('a second start keeps the active job', async () => {
  const jobs = runner(
    () => sparql([]),
    () => Response.json(article),
  );
  const started = await jobs.start();

  expect((await jobs.start()).job!.jobId).toBe(started.job!.jobId);
});

test('a stop ends the job after its current series and keeps the counts', async () => {
  const series = [await storedSeries(), await storedSeries()];
  let requests = 0;
  const jobs: CatalogEnrichmentRunner = new CatalogEnrichmentRunner(
    auth.database,
    new WikidataClient(environment.catalog.budgets, async () =>
      sparql(series.map(({ malId }) => [malId, article.wikibase_item, articleUrl])),
    ),
    new WikipediaClient(environment.catalog.budgets, async () => {
      requests += 1;
      await jobs.stop();

      return Response.json(article);
    }),
    mutations,
    null,
    { wikidataMs: 0, wikipediaMs: 0 },
  );
  await jobs.start();
  await jobs.tick();
  await jobs.tick();

  const { job } = await jobs.status();
  expect(requests).toBe(1);
  expect(job).toMatchObject({
    state: CatalogEnrichmentJobState.Cancelled,
    counts: { [CatalogEnrichmentOutcome.Enriched]: 1 },
    pauses: 0,
    finishedAt: expect.any(String),
  });

  // Without an active job, a stop changes nothing.
  expect((await jobs.stop()).job).toEqual(job);
});
