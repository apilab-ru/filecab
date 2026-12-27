import type { CatalogImportStatus, CatalogUpstreamMissing } from '@filecab/contracts';
import type { PrismaClient } from '../generated/prisma/client';
import type { CatalogImportRunner } from './catalog-import-runner';
import type { CatalogImportScheduler } from './catalog-import-scheduler';
import { latestImportJob } from './import-job-store';

/** Starts and describes the import jobs for catalog operators. */
export class CatalogImportService {
  constructor(
    private readonly database: PrismaClient,
    private readonly runner: CatalogImportRunner,
    private readonly scheduler: CatalogImportScheduler,
  ) {}

  /** Starts an import, or keeps the active job. */
  async start(provider: string): Promise<CatalogImportStatus> {
    await this.runner.start(provider);

    return this.status(provider);
  }

  /** Cancels the active import of a provider. Without an active job, nothing changes. */
  async stop(provider: string): Promise<CatalogImportStatus> {
    await this.runner.stop(provider);

    return this.status(provider);
  }

  /** Returns the latest job of a provider with its next scheduled start. */
  async status(provider: string): Promise<CatalogImportStatus> {
    const [job, nextRunAt, upstreamMissing] = await Promise.all([
      latestImportJob(this.database, provider),
      this.scheduler.nextRunAt(provider),
      this.upstreamMissing(provider),
    ]);

    return { schemaVersion: 1, job, nextRunAt, upstreamMissing };
  }

  /** Counts the stored items that the provider no longer returns. */
  private async upstreamMissing(provider: string): Promise<CatalogUpstreamMissing> {
    // Prisma writes `fetchedAt`, so Prisma must also read it. SQL sees the session time zone.
    const { _count, _min } = await this.database.catalogItem.aggregate({
      where: { upstreamMissing: true, references: { some: { source: provider } } },
      _count: true,
      _min: { fetchedAt: true },
    });

    return { count: _count, oldestFetchedAt: _min.fetchedAt?.toISOString() ?? null };
  }
}
