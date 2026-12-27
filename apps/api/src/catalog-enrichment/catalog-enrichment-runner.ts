import {
  ApiErrorCode,
  CatalogEnrichmentJobState,
  CatalogEnrichmentOutcome,
  DescriptionSourceKey,
  Locale,
  type CatalogEnrichmentJob,
  type CatalogEnrichmentStatus,
  type Snapshot,
} from '@filecab/contracts';
import * as Sentry from '@sentry/nestjs';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { catalogItemData } from '../catalog/catalog-item-data';
import { reportFailure } from '../catalog/catalog-record-report';
import { itemFailure, MAX_PROVIDER_PAUSES, providerPause, sleep } from '../catalog/provider-pause';
import { isDatabaseReachable } from '../database/is-database-reachable';
import { nextRetry } from '../durable-job/job-retry';
import type { CatalogEnrichmentJob as JobRow, PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import type { LibraryMutationService } from '../library/mutation.service';
import { MutationError } from '../library/proposals';
import {
  cancelEnrichmentJob,
  claimEnrichmentJob,
  type EnrichmentJobLease,
  type EnrichmentProgress,
} from './enrichment-job-lease';
import { WIKIDATA_BATCH, type WikidataClient } from './wikidata-client';
import type { WikidataMatch } from './models/wikidata-match';
import { articleTitle, type WikipediaClient } from './wikipedia-client';

/** The provider of the enriched catalog items. */
export const ENRICHMENT_PROVIDER = 'smotret';

/** A UUID lower than every catalog item ID. A new job starts after it. */
const FIRST_CURSOR = '00000000-0000-0000-0000-000000000000';

/** A MyAnimeList ID as it is stored in a reference. */
const MAL_ID = /^[1-9]\d{0,9}$/;

/** Waits after each request to a Wikimedia service. */
export interface EnrichmentPace {
  /** One SPARQL query each 2 seconds. */
  wikidataMs: number;
  /** At most 5 summary requests each second. */
  wikipediaMs: number;
}

const ENRICHMENT_PACE: EnrichmentPace = { wikidataMs: 2000, wikipediaMs: 200 };

/** Holds one stored series and its MyAnimeList reference IDs. */
interface EnrichmentCandidate {
  catalogId: string;
  malIds: string[];
}

/** Converts a stored job to its public model. `now` is the database time. */
function toJob(row: JobRow, now: Date): CatalogEnrichmentJob {
  return {
    jobId: row.id,
    provider: row.provider,
    state: row.state as CatalogEnrichmentJobState,
    counts: row.counts as CatalogEnrichmentJob['counts'],
    entries: row.entries,
    pauses: row.pauses,
    resumeAt:
      row.state === CatalogEnrichmentJobState.Queued && row.runAfter.getTime() > now.getTime()
        ? row.runAfter.toISOString()
        : null,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

/** Returns the valid numbers of stored MyAnimeList IDs. */
function malNumbers(ids: string[]): number[] {
  return ids.filter((id) => MAL_ID.test(id)).map(Number);
}

/** Reports one series that the job could not enrich as a warning. */
function reportItemFailure(jobId: string, catalogId: string, error: unknown): void {
  reportFailure(error, {
    code: 'catalog-enrichment-item-failed',
    subject: `Catalog enrichment skipped item ${catalogId}`,
    reason:
      error instanceof MutationError
        ? { code: error.code, status: 409, message: 'Library entry update failed' }
        : undefined,
    context: { jobId, catalogId },
  });
}

/**
 * Adds English Wikipedia descriptions to stored Smotret series through their MyAnimeList ID.
 * A job starts on an operator request. It reads all series with a MyAnimeList reference in
 * catalog ID order, so a later job also reads changed articles. Several instances can run;
 * claims never overlap.
 */
export class CatalogEnrichmentRunner implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly database: PrismaClient,
    private readonly wikidata: WikidataClient,
    private readonly wikipedia: WikipediaClient,
    private readonly mutations: LibraryMutationService,
    private readonly pollMs: number | null = null,
    private readonly pace: EnrichmentPace = ENRICHMENT_PACE,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.pollMs || this.timer) return;

    this.timer = setInterval(() => void this.tick(), this.pollMs);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);

    this.timer = null;
  }

  /** Returns the latest job. */
  async status(): Promise<CatalogEnrichmentStatus> {
    const row = await this.database.catalogEnrichmentJob.findFirst({
      where: { provider: ENRICHMENT_PROVIDER },
      orderBy: { createdAt: 'desc' },
    });
    const [{ now }] = await this.database.$queryRaw<[{ now: Date }]>`SELECT now() AS "now"`;

    return { schemaVersion: 1, job: row ? toJob(row, now) : null };
  }

  /** Starts a job at once. An active job stays, and a waiting job runs at once. */
  async start(): Promise<CatalogEnrichmentStatus> {
    await this.database.$executeRaw`
      INSERT INTO "CatalogEnrichmentJob" ("id", "provider", "state")
      VALUES (${randomUUID()}::uuid, ${ENRICHMENT_PROVIDER}, 'queued')
      ON CONFLICT ("provider") WHERE "state" IN ('queued', 'running') DO NOTHING`;
    await this.database.$executeRaw`
      UPDATE "CatalogEnrichmentJob"
      SET "runAfter" = now()
      WHERE "provider" = ${ENRICHMENT_PROVIDER} AND "state" = 'queued' AND "runAfter" > now()`;

    if (this.timer) setImmediate(() => void this.tick());

    return this.status();
  }

  /**
   * Cancels the active job and keeps its counts. A running job stops before its next series.
   * Without an active job, nothing changes.
   */
  async stop(): Promise<CatalogEnrichmentStatus> {
    await cancelEnrichmentJob(this.database, ENRICHMENT_PROVIDER);

    return this.status();
  }

  /** Runs ready jobs. Reports failures; never rejects. */
  async tick(): Promise<void> {
    if (this.running) return;

    this.running = true;
    try {
      while (await this.runOnce());
    } catch (error) {
      // The next poll tries again, so a database outage does not end the poll.
      Sentry.captureException(error);
    } finally {
      this.running = false;
    }
  }

  /** Claims one ready job, or a running job with an expired lock, and runs one batch. */
  async runOnce(): Promise<boolean> {
    const claimed = await claimEnrichmentJob(this.database);

    if (!claimed) return false;

    const {
      job: { id },
      lease,
    } = claimed;

    try {
      const job = await this.database.catalogEnrichmentJob.findUniqueOrThrow({
        where: { id },
      });

      await this.batch(job, lease);
    } catch (error) {
      // When the database is still down, this write fails too. The lock then expires.
      await this.retry(id, lease, error);
    }

    return true;
  }

  /** Selects the next Smotret series with a MyAnimeList reference in catalog ID order. */
  private candidates(cursor: string): Promise<EnrichmentCandidate[]> {
    return this.database.$queryRaw<EnrichmentCandidate[]>`
      SELECT m."catalogId", array_agg(m."externalId" ORDER BY m."externalId") AS "malIds"
      FROM "CatalogReference" m
      WHERE m."source" = 'myanimelist'
        AND m."catalogId" > ${cursor}::uuid
        AND EXISTS (
          SELECT 1 FROM "CatalogReference" s
          WHERE s."catalogId" = m."catalogId" AND s."source" = ${ENRICHMENT_PROVIDER}
        )
      GROUP BY m."catalogId"
      ORDER BY m."catalogId"
      LIMIT ${WIKIDATA_BATCH}`;
  }

  /** Enriches up to one batch of series, then requeues, pauses or finishes the job. */
  private async batch(job: JobRow, lease: EnrichmentJobLease): Promise<void> {
    const progress: EnrichmentProgress = {
      cursor: job.cursor ?? FIRST_CURSOR,
      counts: { ...(job.counts as CatalogEnrichmentJob['counts']) },
      entries: job.entries,
    };
    const candidates = await this.candidates(progress.cursor);
    let matches: Map<number, WikidataMatch[]>;

    try {
      matches = await this.lookup(candidates);
    } catch (error) {
      const pause = providerPause(error, job.pauses);

      if (pause) return this.wait(job, lease, progress, pause.delayMs);

      if (!itemFailure(error)) throw error;

      return this.finish(lease, CatalogEnrichmentJobState.Failed, error.safeMessage);
    }

    for (const candidate of candidates) {
      // Another instance owns the job after a stall, so this one stops.
      if (!(await lease.renew())) return;

      let outcome: CatalogEnrichmentOutcome;
      try {
        const enriched = await this.enrich(candidate, matches);
        outcome = enriched ? CatalogEnrichmentOutcome.Enriched : CatalogEnrichmentOutcome.NotFound;

        if (enriched)
          progress.entries += await this.mutations.refreshCatalogEntries(candidate.catalogId);
      } catch (error) {
        const pause = providerPause(error, job.pauses);

        if (pause) return this.wait(job, lease, progress, pause.delayMs);

        // Without a database, the failure does not belong to this item.
        if (!(await isDatabaseReachable(this.database))) throw error;

        reportItemFailure(job.id, candidate.catalogId, error);
        outcome = CatalogEnrichmentOutcome.Failed;
      }

      progress.counts[outcome] = (progress.counts[outcome] ?? 0) + 1;
      progress.cursor = candidate.catalogId;

      const saved = await lease.save({
        state: CatalogEnrichmentJobState.Running,
        progress,
        error: null,
      });

      if (!saved) return;
    }

    if (candidates.length < WIKIDATA_BATCH)
      return this.finish(lease, CatalogEnrichmentJobState.Succeeded);

    // Other jobs can run before the next batch.
    await lease.save({ state: CatalogEnrichmentJobState.Queued });
  }

  /** Reads the Wikidata items of all MyAnimeList IDs of a batch. */
  private async lookup(candidates: EnrichmentCandidate[]): Promise<Map<number, WikidataMatch[]>> {
    const ids = [...new Set(candidates.flatMap((candidate) => malNumbers(candidate.malIds)))];
    const matches = new Map<number, WikidataMatch[]>();

    for (let start = 0; start < ids.length; start += WIKIDATA_BATCH) {
      const found = await this.wikidata.matches(ids.slice(start, start + WIKIDATA_BATCH));

      for (const [id, items] of found) matches.set(id, items);

      await sleep(this.pace.wikidataMs);
    }

    return matches;
  }

  /**
   * Stores the article lead of a series as its `en` description. Returns false without exactly
   * one Wikidata item, or without an English article of that item.
   */
  private async enrich(
    candidate: EnrichmentCandidate,
    matches: Map<number, WikidataMatch[]>,
  ): Promise<boolean> {
    const items = new Map(
      malNumbers(candidate.malIds)
        .flatMap((id) => matches.get(id) ?? [])
        .map((match) => [match.itemId, match]),
    );

    // Several items can describe a series, a season and a franchise. Do not guess.
    if (items.size !== 1) return false;

    const [{ itemId, articleUrl }] = [...items.values()];
    const title = articleUrl ? articleTitle(articleUrl) : null;

    if (!articleUrl || !title) return false;

    // A failed request also counts against the rate limit.
    const summary = await this.wikipedia.summary(title).finally(() => sleep(this.pace.wikipediaMs));

    // A redirect can lead to the article of another item, for example of the franchise.
    if (!summary || summary.itemId !== itemId || summary.type !== 'standard' || !summary.extract)
      return false;

    await this.store(candidate.catalogId, summary.extract, articleUrl);

    return true;
  }

  /**
   * Replaces only the `en` description and its source. The row lock keeps the fields that a
   * concurrent provider refresh writes.
   */
  private async store(catalogId: string, description: string, url: string): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      const [row] = await transaction.$queryRaw<
        Array<{ snapshot: Snapshot; alternativeTitles: string[] }>
      >`
        SELECT "snapshot", "alternativeTitles" FROM "CatalogItem"
        WHERE "id" = ${catalogId}::uuid
        FOR UPDATE`;

      if (!row) throw new ApiException(404, ApiErrorCode.NotFound, 'Catalog item was not found');

      const source = row.snapshot.descriptionSources?.[Locale.En];

      if (
        row.snapshot.descriptions[Locale.En] === description &&
        source?.source === DescriptionSourceKey.Wikipedia &&
        source.url === url
      )
        return;

      const snapshot: Snapshot = {
        ...row.snapshot,
        descriptions: { ...row.snapshot.descriptions, [Locale.En]: description },
        descriptionSources: {
          ...row.snapshot.descriptionSources,
          [Locale.En]: { source: DescriptionSourceKey.Wikipedia, url },
        },
      };

      await transaction.catalogItem.update({
        where: { id: catalogId },
        data: await catalogItemData(transaction, snapshot, row.alternativeTitles),
      });
    });
  }

  /** Saves the progress and waits for the service, or fails the job after too many waits. */
  private async wait(
    job: JobRow,
    lease: EnrichmentJobLease,
    progress: EnrichmentProgress,
    delayMs: number,
  ): Promise<void> {
    const pauses = job.pauses + 1;
    const change =
      pauses > MAX_PROVIDER_PAUSES
        ? { state: CatalogEnrichmentJobState.Failed, error: 'Too many provider pauses' }
        : { state: CatalogEnrichmentJobState.Queued, error: null, delayMs };

    await lease.save({ ...change, progress, pauses });
  }

  /** Reports an unexpected failure, then requeues the job or fails it after the last attempt. */
  private async retry(id: string, lease: EnrichmentJobLease, error: unknown): Promise<void> {
    Sentry.captureException(error);
    // The batch can have saved progress and cleared the error, so read it again.
    const job = await this.database.catalogEnrichmentJob.findUniqueOrThrow({ where: { id } });
    const { error: reason, delayMs } = nextRetry(job.error, 'Unexpected error');

    if (delayMs === null) return this.finish(lease, CatalogEnrichmentJobState.Failed, reason);

    await lease.save({ state: CatalogEnrichmentJobState.Queued, error: reason, delayMs });
  }

  /** Ends a job. */
  private async finish(
    lease: EnrichmentJobLease,
    state: CatalogEnrichmentJobState,
    error: string | null = null,
  ): Promise<void> {
    await lease.save({ state, error });
  }
}
