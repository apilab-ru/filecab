import type { CatalogEnrichmentJob } from '@filecab/contracts';
import { cancelJob, claimJob, type JobLease, type JobTable } from '../durable-job/job-lease';
import { Prisma, type PrismaClient } from '../generated/prisma/client';

/** Holds the saved progress of a job. */
export interface EnrichmentProgress {
  cursor: string;
  counts: CatalogEnrichmentJob['counts'];
  entries: number;
}

/** The lock of a claimed enrichment job. */
export type EnrichmentJobLease = JobLease<EnrichmentProgress>;

const ENRICHMENT_JOBS: JobTable<EnrichmentProgress> = {
  name: Prisma.sql`"CatalogEnrichmentJob"`,
  claimed: Prisma.sql`"id"`,
  progressColumns: ({ cursor, counts, entries }) => [
    Prisma.sql`"cursor" = ${cursor}::uuid`,
    Prisma.sql`"counts" = ${JSON.stringify(counts)}::jsonb`,
    Prisma.sql`"entries" = ${entries}`,
  ],
};

/** Claims one ready job, or a running job with an expired lock. */
export function claimEnrichmentJob(database: PrismaClient) {
  return claimJob<{ id: string }, EnrichmentProgress>(database, ENRICHMENT_JOBS);
}

/** Cancels the active job of a provider. */
export async function cancelEnrichmentJob(database: PrismaClient, provider: string): Promise<void> {
  await cancelJob(database, ENRICHMENT_JOBS, Prisma.sql`"provider" = ${provider}`);
}
