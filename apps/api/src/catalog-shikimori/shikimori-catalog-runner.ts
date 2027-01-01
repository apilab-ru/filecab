import { ApiErrorCode, QuickMarkingJobKind, QuickMarkingOutcome } from '@filecab/contracts';
import * as Sentry from '@sentry/nestjs';
import { itemFailure } from '../catalog/provider-pause';
import { Prisma } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import type { LibraryMutationService } from '../library/mutation.service';
import type { QuickMarkingJobRunner } from '../mark-queue/quick-marking-job-runner';
import type { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import type { ShikimoriCatalogClient, ShikimoriGraphqlAnime } from './models/shikimori-catalog';
import { SHIKIMORI_CATALOG_BATCH_SIZE, ShikimoriCatalogDenied } from './shikimori-catalog.client';
import { shikimoriCatalogFields } from './shikimori-catalog-mapping';
import type { ShikimoriCatalogScheduler } from './shikimori-catalog-scheduler';
import {
  SHIKIMORI_CATALOG_DENIED_REASON,
  type ShikimoriCatalogReference,
  type ShikimoriCatalogStore,
} from './shikimori-catalog-store';

/** The refusal of a start without the registered application name. */
export const SHIKIMORI_CATALOG_NO_USER_AGENT =
  'Set SHIKIMORI_USER_AGENT to start the Shikimori job';

/** A query error of the database engine, for example a value that a column rejects. */
const PRISMA_QUERY_ERROR = /^P2\d{3}$/;

/** The durable progress of a Shikimori job. */
interface ShikimoriCatalogProgress {
  /** The job took the cursor of an earlier job that Shikimori stopped. */
  started?: boolean;
}

/**
 * Reads the Shikimori fields of the catalog items with a `shikimori` reference, 50 references in
 * each request. The cursor is the last Shikimori ID of a finished batch. See
 * specs/quick-marking.md#shikimori-job.
 */
export class ShikimoriCatalogRunner implements QuickMarkingJobRunner {
  readonly job = QuickMarkingJobKind.Shikimori;

  constructor(
    private readonly jobs: QuickMarkingJobStore,
    private readonly catalog: ShikimoriCatalogStore,
    private readonly mutations: LibraryMutationService,
    /** Null without `SHIKIMORI_USER_AGENT`. */
    private readonly client: ShikimoriCatalogClient | null,
    private readonly scheduler?: ShikimoriCatalogScheduler,
  ) {}

  canStart(): Promise<string | null> {
    return Promise.resolve(this.client ? null : SHIKIMORI_CATALOG_NO_USER_AGENT);
  }

  nextRunAt(): Date | null {
    return (this.client && this.scheduler?.nextRunAt()) || null;
  }

  async run(jobId: string, signal: AbortSignal): Promise<void> {
    if (!this.client)
      throw new ApiException(503, ApiErrorCode.ServiceUnavailable, SHIKIMORI_CATALOG_NO_USER_AGENT);

    let cursor = await this.startCursor(jobId);

    while (!signal.aborted) {
      const references = await this.catalog.references(cursor, SHIKIMORI_CATALOG_BATCH_SIZE);

      if (!references.length) return;

      if (!(await this.readBatch(jobId, this.client, references))) return;

      cursor = references.at(-1)!.shikimoriId;
      await this.jobs.savePosition(jobId, { cursor, progress: { started: true } });
    }
  }

  /**
   * Returns the saved cursor. A new job continues at the cursor of an earlier job that Shikimori
   * stopped with HTTP 403.
   */
  private async startCursor(jobId: string): Promise<string | null> {
    const position = await this.jobs.position(jobId);

    if (position.cursor !== null || (position.progress as ShikimoriCatalogProgress)?.started)
      return position.cursor;

    const cursor = await this.catalog.deniedCursor(jobId);
    await this.jobs.savePosition(jobId, { cursor, progress: { started: true } });

    return cursor;
  }

  /**
   * Reads and writes one batch. An invalid response fails only this batch. Returns false when the
   * job no longer runs, without a request.
   */
  private async readBatch(
    jobId: string,
    client: ShikimoriCatalogClient,
    references: ShikimoriCatalogReference[],
  ): Promise<boolean> {
    let animes: ShikimoriGraphqlAnime[] | null;

    try {
      // A stop from another process clears the claim only at the next renewal, so check the job row.
      animes = await client.animes(
        references.map((reference) => reference.shikimoriId),
        () => this.jobs.isRunning(jobId),
      );
    } catch (error) {
      if (error instanceof ShikimoriCatalogDenied)
        throw new ApiException(403, ApiErrorCode.Forbidden, SHIKIMORI_CATALOG_DENIED_REASON);

      if (!itemFailure(error)) throw error;

      Sentry.captureMessage('Shikimori catalog batch failed', {
        level: 'warning',
        extra: {
          jobId,
          provider: 'shikimori',
          externalIds: `${references[0]!.shikimoriId}..${references.at(-1)!.shikimoriId}`,
          reason: error.safeMessage,
        },
      });
      await this.jobs.addCounts(jobId, {
        [QuickMarkingOutcome.Failed]: references.length,
        [QuickMarkingOutcome.Requests]: 1,
      });

      return true;
    }

    if (animes === null) return false;

    const { updated, failed, entries } = await this.write(jobId, references, animes);
    const counts = {
      [QuickMarkingOutcome.Updated]: updated,
      [QuickMarkingOutcome.Failed]: failed,
      [QuickMarkingOutcome.Missing]: references.length - updated - failed,
      [QuickMarkingOutcome.Requests]: 1,
    };
    await this.jobs.addCounts(jobId, counts, entries);

    return true;
  }

  /**
   * Writes the found records to their catalog items and publishes changed snapshots. A rejected
   * write fails only its record. Returns the numbers of written and failed references and of
   * refreshed library entries.
   */
  private async write(
    jobId: string,
    references: ShikimoriCatalogReference[],
    animes: ShikimoriGraphqlAnime[],
  ): Promise<{ updated: number; failed: number; entries: number }> {
    const records = new Map(animes.map((anime) => [anime.id, shikimoriCatalogFields(anime)]));
    const prequels = await this.catalog.catalogIds([
      ...new Set([...records.values()].flatMap((fields) => fields.prequelShikimoriIds ?? [])),
    ]);
    let updated = 0;
    let failed = 0;
    let entries = 0;

    for (const reference of references) {
      const fields = records.get(reference.shikimoriId);

      if (!fields) continue;

      const prequelIds = fields.prequelShikimoriIds?.flatMap((id) => {
        const catalogId = prequels.get(id);

        return catalogId ? [catalogId] : [];
      });

      let changed = false;

      try {
        changed = await this.catalog.write(reference.catalogId, fields, prequelIds);
        updated += 1;
      } catch (error) {
        if (!rejectedRecord(error)) throw error;

        failed += 1;
        Sentry.captureMessage('Shikimori catalog record failed', {
          level: 'warning',
          extra: {
            jobId,
            provider: 'shikimori',
            externalId: reference.shikimoriId,
            catalogId: reference.catalogId,
            reason: error.name,
          },
        });
      }

      if (changed) entries += await this.mutations.refreshCatalogEntries(reference.catalogId);
    }

    return { updated, failed, entries };
  }
}

/**
 * Tells whether the database rejected the values of one record. A connection failure is not one:
 * it stops the job.
 */
function rejectedRecord(error: unknown): error is Error {
  return (
    error instanceof Prisma.PrismaClientValidationError ||
    (error instanceof Prisma.PrismaClientKnownRequestError && PRISMA_QUERY_ERROR.test(error.code))
  );
}
