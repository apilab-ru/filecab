import 'reflect-metadata';
import {
  ApiErrorCode,
  CatalogImportJobKind,
  CatalogImportJobState,
  CatalogImportOutcome,
  CatalogImportPhase,
  Category,
  emptySnapshot,
  Granularity,
  type CatalogImportStatus,
} from '@filecab/contracts';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CatalogGenreResolver } from '../catalog/catalog-genre-resolver';
import { CatalogIdentityService } from '../catalog/catalog-identity.service';
import { validateEnvironment } from '../config/environment';
import { createDatabaseClient } from '../database/client';
import { ApiException } from '../http/api-error';
import { createApiApplication } from '../http/application';
import { CatalogImportRunner } from './catalog-import-runner';
import { CatalogImportScheduler } from './catalog-import-scheduler';
import { latestImportJob } from './import-job-store';
import {
  ImportStepResult,
  type ImportJobContext,
  type ImportSource,
  type ImportStep,
} from './model-import-source';

const environment = validateEnvironment({
  ...process.env,
  NODE_ENV: 'test',
  WEBSITE_ORIGINS: 'http://127.0.0.1:5173',
  CATALOG_SCHEDULE_ENABLED: 'true',
});

const database = createDatabaseClient(environment.databaseUrl);

const PROVIDER = 'smotret';

const MISSING_ID = `import-fixture-${randomUUID()}`;

type StepFunction = ImportSource['step'];

/** Builds a source of one provider whose steps come from a function. */
function sourceOf(step: StepFunction, changes: Partial<ImportSource> = {}): ImportSource {
  return {
    provider: PROVIDER,
    available: () => true,
    scheduledKind: async () => CatalogImportJobKind.NewSeries,
    start: async () => ({ phase: CatalogImportPhase.List, cursor: '0', progress: {} }),
    step,
    ...changes,
  };
}

/** Stores one title in each step until the cursor is 3. */
async function countToThree(job: ImportJobContext): Promise<ImportStep> {
  const cursor = Number(job.cursor) + 1;

  return {
    result: cursor < 3 ? ImportStepResult.Continue : ImportStepResult.Done,
    phase: CatalogImportPhase.List,
    cursor: String(cursor),
    progress: { largest: cursor },
    counts: { [CatalogImportOutcome.Created]: 1 },
    entries: 2,
  };
}

/** Ends the wait of a paused job. */
async function endWait(): Promise<void> {
  await database.$executeRaw`UPDATE "CatalogImportJob" SET "runAfter" = now()`;
}

/** Reads the lock of the only job. */
async function lockOf(): Promise<number> {
  const [{ lock }] = await database.$queryRaw<[{ lock: number }]>`
    SELECT EXTRACT(EPOCH FROM "lockedUntil")::float8 AS "lock" FROM "CatalogImportJob"`;

  return lock;
}

/** Waits until a function was called. */
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

beforeEach(async () => {
  await database.catalogImportJob.deleteMany();
  await database.catalogScheduledRun.deleteMany();
});

afterEach(() => vi.useRealTimers());

afterAll(async () => {
  await database.catalogImportJob.deleteMany();
  await database.catalogScheduledRun.deleteMany();
  await database.catalogItem.deleteMany({
    where: { references: { some: { externalId: MISSING_ID } } },
  });
  await database.$disconnect();
});

describe('import job runner', () => {
  test('a shutdown returns the job to the queue, and another instance continues it', async () => {
    const started = deferred();
    const first = new CatalogImportRunner(database, [
      sourceOf(async (job, signal) => {
        if (job.cursor === '1') {
          started.resolve();
          await new Promise((resolve) => signal.addEventListener('abort', resolve));
        }

        return countToThree(job);
      }),
    ]);
    await first.start(PROVIDER);
    const run = first.tick();
    await started.promise;
    await first.onModuleDestroy();
    await run;

    const waiting = await latestImportJob(database, PROVIDER);
    expect(waiting).toMatchObject({ state: CatalogImportJobState.Queued, resumeAt: null });

    const cursors: Array<string | null> = [];
    await new CatalogImportRunner(database, [
      sourceOf((job) => {
        cursors.push(job.cursor);

        return countToThree(job);
      }),
    ]).tick();

    expect(cursors).toEqual(['2']);
    expect(await latestImportJob(database, PROVIDER)).toMatchObject({
      jobId: waiting!.jobId,
      state: CatalogImportJobState.Succeeded,
      counts: { [CatalogImportOutcome.Created]: 3 },
      entries: 6,
      finishedAt: expect.any(String),
    });
    expect(await database.catalogImportJob.findFirst()).toMatchObject({ progress: { largest: 3 } });
  });

  test('an instance that lost its lock cannot change the job', async () => {
    const started = deferred();
    const release = deferred();
    const lost = new CatalogImportRunner(database, [
      sourceOf(async (job) => {
        started.resolve();
        await release.promise;

        return countToThree(job);
      }),
    ]);
    await lost.start(PROVIDER);
    const run = lost.tick();
    await started.promise;
    await database.$executeRaw`
      UPDATE "CatalogImportJob" SET "lockedUntil" = now() - interval '1 second'`;

    await new CatalogImportRunner(database, [sourceOf(countToThree)]).tick();
    release.resolve();
    await run;

    expect(await latestImportJob(database, PROVIDER)).toMatchObject({
      state: CatalogImportJobState.Succeeded,
      counts: { [CatalogImportOutcome.Created]: 3 },
    });
  });

  test('a long step renews the lock, and aborts when another instance has the job', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const started = deferred();
    let aborted = false;
    const runner = new CatalogImportRunner(database, [
      sourceOf(async (job, signal) => {
        started.resolve();
        await new Promise((resolve) => signal.addEventListener('abort', resolve));
        aborted = true;

        return countToThree(job);
      }),
    ]);
    await runner.start(PROVIDER);
    const run = runner.tick();
    await started.promise;
    const lock = await lockOf();

    vi.advanceTimersByTime(30_000);
    await vi.waitFor(async () => expect(await lockOf()).toBeGreaterThan(lock));
    expect(aborted).toBe(false);

    await database.$executeRaw`
      UPDATE "CatalogImportJob" SET "lockedUntil" = now() + interval '1 hour'`;
    vi.advanceTimersByTime(30_000);
    await run;

    expect(aborted).toBe(true);
    expect(await database.catalogImportJob.findFirst()).toMatchObject({ cursor: '0', counts: {} });
  });

  test('a rate limit pauses the job, and a second start continues it at once', async () => {
    let limited = true;
    const runner = new CatalogImportRunner(database, [
      sourceOf(async (job) => {
        if (job.cursor === '1' && limited)
          throw new ApiException(429, ApiErrorCode.RateLimited, 'Limit', true, undefined, 600);

        return countToThree(job);
      }),
    ]);
    await runner.start(PROVIDER);
    await runner.tick();

    const paused = await latestImportJob(database, PROVIDER);
    expect(paused).toMatchObject({
      state: CatalogImportJobState.Queued,
      counts: { [CatalogImportOutcome.Created]: 1 },
    });
    const wait = Date.parse(paused!.resumeAt!) - Date.now();
    expect(wait).toBeGreaterThan(500_000);
    expect(wait).toBeLessThan(700_000);

    limited = false;
    await runner.tick();
    expect((await latestImportJob(database, PROVIDER))!.state).toBe(CatalogImportJobState.Queued);

    await runner.start(PROVIDER);
    await runner.tick();
    expect(await latestImportJob(database, PROVIDER)).toMatchObject({
      jobId: paused!.jobId,
      state: CatalogImportJobState.Succeeded,
    });
  });

  test('five unexpected errors in a row fail the job, and progress resets them', async () => {
    let calls = 0;
    const runner = new CatalogImportRunner(database, [
      sourceOf(async (job) => {
        calls += 1;

        // The second call makes progress. All others fail.
        if (calls === 2) return countToThree(job);

        throw new Error('Broken step');
      }),
    ]);
    await runner.start(PROVIDER);

    for (let run = 0; run < 5; run += 1) {
      await runner.tick();
      expect((await latestImportJob(database, PROVIDER))!.state).toBe(CatalogImportJobState.Queued);
      await endWait();
    }

    await runner.tick();
    expect(await latestImportJob(database, PROVIDER)).toMatchObject({
      state: CatalogImportJobState.Failed,
      error: 'Unexpected error',
    });
    expect(calls).toBe(7);
  });

  test('a stop ends the step after its current record and keeps the counts', async () => {
    const started = deferred();
    const cursors: Array<string | null> = [];
    const runner = new CatalogImportRunner(database, [
      sourceOf(async (job, signal) => {
        cursors.push(job.cursor);

        if (job.cursor === '1') {
          started.resolve();
          await new Promise((resolve) => signal.addEventListener('abort', resolve));
        }

        return countToThree(job);
      }),
    ]);
    await runner.start(PROVIDER);
    const run = runner.tick();
    await started.promise;
    await runner.stop(PROVIDER);
    await run;
    await runner.tick();

    expect(cursors).toEqual(['0', '1']);
    expect(await latestImportJob(database, PROVIDER)).toMatchObject({
      state: CatalogImportJobState.Cancelled,
      counts: { [CatalogImportOutcome.Created]: 2 },
      entries: 4,
      finishedAt: expect.any(String),
    });
  });

  test('a stop from another instance keeps the job cancelled after the running step', async () => {
    const started = deferred();
    const release = deferred();
    let steps = 0;
    const runner = new CatalogImportRunner(database, [
      sourceOf(async (job) => {
        steps += 1;

        if (job.cursor === '1') {
          started.resolve();
          await release.promise;
        }

        return countToThree(job);
      }),
    ]);
    await runner.start(PROVIDER);
    const run = runner.tick();
    await started.promise;
    await new CatalogImportRunner(database, [sourceOf(countToThree)]).stop(PROVIDER);
    release.resolve();
    await run;

    expect(steps).toBe(2);
    expect(await latestImportJob(database, PROVIDER)).toMatchObject({
      state: CatalogImportJobState.Cancelled,
      counts: { [CatalogImportOutcome.Created]: 2 },
    });
  });

  test('a stop from another instance ends a running step before its next record', async () => {
    const records: number[] = [];
    const runner = new CatalogImportRunner(database, [
      sourceOf(async (_job, _signal, active) => {
        let done = 0;

        for (const record of [1, 2, 3]) {
          if (!(await active())) break;

          records.push(record);
          done += 1;

          // Another instance handles the stop route: only the row changes.
          if (record === 1)
            await database.$executeRaw`
              UPDATE "CatalogImportJob" SET "state" = 'cancelled', "finishedAt" = now()`;
        }

        return {
          result: ImportStepResult.Continue,
          phase: CatalogImportPhase.List,
          cursor: String(done),
          progress: {},
          counts: { [CatalogImportOutcome.Created]: done },
        };
      }),
    ]);
    await runner.start(PROVIDER);
    await runner.tick();

    expect(records).toEqual([1]);
    expect(await latestImportJob(database, PROVIDER)).toMatchObject({
      state: CatalogImportJobState.Cancelled,
      counts: { [CatalogImportOutcome.Created]: 1 },
    });
  });

  test('a shutdown during the job check lets no next record start', async () => {
    let allowed: boolean | undefined;
    let stopped: Promise<void> | undefined;
    const runner: CatalogImportRunner = new CatalogImportRunner(database, [
      sourceOf(async (job, _signal, active) => {
        const check = active();
        stopped = runner.onModuleDestroy();
        allowed = await check;

        return countToThree(job);
      }),
    ]);
    await runner.start(PROVIDER);
    await runner.tick();
    await stopped;

    expect(allowed).toBe(false);
  });

  test('two instances start and run one job', async () => {
    let parallel = 0;
    let most = 0;
    const step: StepFunction = async (job) => {
      parallel += 1;
      most = Math.max(most, parallel);
      await new Promise((resolve) => setTimeout(resolve, 20));
      parallel -= 1;

      return countToThree(job);
    };
    const runners = [1, 2].map(() => new CatalogImportRunner(database, [sourceOf(step)]));

    await Promise.all(runners.map((runner) => runner.start(PROVIDER)));
    await Promise.all(runners.map((runner) => runner.tick()));

    expect(await database.catalogImportJob.count()).toBe(1);
    expect(most).toBe(1);
  });
});

describe('import job schedule', () => {
  /** Builds a scheduler whose last start time was `hours` hours ago. */
  function scheduler(source: ImportSource, hours = 1, enabled = true): CatalogImportScheduler {
    const start = new Date(Date.now() - hours * 3_600_000);

    return new CatalogImportScheduler(
      database,
      [source],
      { enabled, hourUtc: start.getUTCHours(), minuteUtc: start.getUTCMinutes() },
      false,
    );
  }

  test('several instances start one job for each start time, also after a missed one', async () => {
    const instances = [1, 2, 3].map(() => scheduler(sourceOf(countToThree)));

    await Promise.all(instances.map((instance) => instance.tick()));
    expect(await database.catalogImportJob.findMany()).toMatchObject([
      { kind: CatalogImportJobKind.NewSeries, state: CatalogImportJobState.Queued },
    ]);

    await database.catalogImportJob.updateMany({ data: { state: 'succeeded' } });
    await instances[0].tick();
    expect(await database.catalogImportJob.count()).toBe(1);

    // The last start is 3 days old, so one start replaces the missed ones.
    await database.catalogScheduledRun.updateMany({ data: { date: '2026-01-01' } });
    await instances[0].tick();
    await instances[0].tick();
    expect(await database.catalogImportJob.count()).toBe(2);
  });

  test('an active job or a failed condition passes the start time until the next day', async () => {
    const source = sourceOf(countToThree);
    await new CatalogImportRunner(database, [source]).start(PROVIDER);
    await scheduler(source).tick();
    await database.catalogImportJob.updateMany({ data: { state: 'succeeded' } });
    await scheduler(source).tick();
    expect(await database.catalogImportJob.count()).toBe(1);

    await database.catalogScheduledRun.deleteMany();
    await scheduler(sourceOf(countToThree, { scheduledKind: async () => null })).tick();
    await scheduler(source).tick();
    expect(await database.catalogImportJob.count()).toBe(1);
  });

  test('gives the next start time, and none when the schedule starts no job', async () => {
    const source = sourceOf(countToThree);
    const next = Date.parse((await scheduler(source).nextRunAt(PROVIDER))!) - Date.now();
    expect(next).toBeGreaterThan(22.9 * 3_600_000);
    expect(next).toBeLessThan(23.1 * 3_600_000);

    const off = scheduler(source, 1, false);
    await off.tick();
    expect(await off.nextRunAt(PROVIDER)).toBeNull();
    expect(await database.catalogImportJob.count()).toBe(0);
    expect(
      await scheduler(sourceOf(countToThree, { scheduledKind: async () => null })).nextRunAt(
        PROVIDER,
      ),
    ).toBeNull();
  });
});

describe('import routes', () => {
  let app: NestExpressApplication | undefined;

  /** Starts the API with one source. Development mode needs no sign-in. */
  async function api(mode: 'development' | 'test', source: ImportSource): Promise<string> {
    app = await createApiApplication(
      { ...environment, mode },
      {
        diagnostic: () => {},
        listSync: { adapters: [], pollMs: null },
        catalogMatch: { pollMs: null },
        catalogRefresh: { pollMs: null },
        catalogModules: {
          import: { pollMs: null, sources: [source] },
          enrichment: { pollMs: null },
          poster: { pollMs: null },
        },
      },
    );
    await app.listen(0, '127.0.0.1');

    return `${await app.getUrl()}/api/v1/catalog/admin/import`;
  }

  /** Sends a start request. */
  function post(url: string, body: unknown): Promise<Response> {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  test('start a job, return the active one and describe the missing records', async () => {
    const fetchedAt = new Date('2026-01-02T03:04:05.000Z');
    const identity = new CatalogIdentityService(database, new CatalogGenreResolver(database));
    const { catalogId } = await identity.observe(
      Category.Anime,
      Granularity.Series,
      { ...emptySnapshot(), references: [{ source: PROVIDER, id: MISSING_ID }] },
      [],
      { fetchedAt },
    );
    await database.catalogItem.update({
      where: { id: catalogId },
      data: { upstreamMissing: true },
    });
    const url = await api('development', sourceOf(countToThree));

    expect(await (await fetch(`${url}?provider=tmdb`)).json()).toEqual({
      schemaVersion: 1,
      job: null,
      nextRunAt: null,
      upstreamMissing: { count: 0, oldestFetchedAt: null },
    });

    const response = await post(url, { provider: PROVIDER });
    const started = (await response.json()) as CatalogImportStatus;
    expect(response.status).toBe(202);
    expect(started).toMatchObject({
      job: { kind: CatalogImportJobKind.Full, state: CatalogImportJobState.Queued },
      nextRunAt: expect.any(String),
      upstreamMissing: { count: 1, oldestFetchedAt: fetchedAt.toISOString() },
    });
    const again = (await (await post(url, { provider: PROVIDER })).json()) as CatalogImportStatus;
    expect(again.job!.jobId).toBe(started.job!.jobId);
    expect(Math.abs(Date.parse(started.job!.createdAt) - Date.now())).toBeLessThan(60_000);
  });

  test('stop the active job, and change nothing without one', async () => {
    const url = await api('development', sourceOf(countToThree));
    const started = (await (await post(url, { provider: PROVIDER })).json()) as CatalogImportStatus;

    const response = await post(`${url}/stop`, { provider: PROVIDER });
    const stopped = (await response.json()) as CatalogImportStatus;
    expect(response.status).toBe(200);
    expect(stopped.job).toMatchObject({
      jobId: started.job!.jobId,
      state: CatalogImportJobState.Cancelled,
      pauses: 0,
      finishedAt: expect.any(String),
    });

    const again = await post(`${url}/stop`, { provider: PROVIDER });
    expect(again.status).toBe(200);
    expect(((await again.json()) as CatalogImportStatus).job).toEqual(stopped.job);
    expect((await post(`${url}/stop`, { provider: 'kinopoisk' })).status).toBe(400);
  });

  test('reject an unknown and a disabled provider', async () => {
    const url = await api('development', sourceOf(countToThree, { available: () => false }));

    expect((await post(url, { provider: 'kinopoisk' })).status).toBe(400);
    expect((await fetch(url)).status).toBe(400);

    const disabled = await post(url, { provider: PROVIDER });
    expect(disabled.status).toBe(503);
    expect(await disabled.json()).toMatchObject({ code: ApiErrorCode.ProviderUnavailable });
    expect(await database.catalogImportJob.count()).toBe(0);
  });

  test('need an operator', async () => {
    const url = await api('test', sourceOf(countToThree));

    expect((await post(url, { provider: PROVIDER })).status).toBe(401);
    expect((await fetch(`${url}?provider=${PROVIDER}`)).status).toBe(401);
  });
});
