import {
  CatalogImportJobState,
  type CatalogImportJob,
  type CatalogImportJobKind,
} from '@filecab/contracts';
import { randomUUID } from 'node:crypto';
import { cancelJob, claimJob, type JobLease, type JobTable } from '../durable-job/job-lease';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import type { ImportPosition } from './model-import-source';

/** Holds the saved progress of a job. */
export interface ImportProgress extends ImportPosition {
  counts: CatalogImportJob['counts'];
  entries: number;
}

/** A job that this process claimed. */
export interface ClaimedImportJob extends ImportProgress {
  id: string;
  kind: CatalogImportJobKind;
  pauses: number;
  error: string | null;
}

/** The lock of a claimed import job. */
export type ImportJobLease = JobLease<ImportProgress>;

const IMPORT_JOBS: JobTable<ImportProgress> = {
  name: Prisma.sql`"CatalogImportJob"`,
  claimed: Prisma.sql`"id", "kind", "phase", "cursor", "progress", "counts", "entries", "pauses",
    "error"`,
  progressColumns: ({ phase, cursor, progress, counts, entries }) => [
    Prisma.sql`"phase" = ${phase}`,
    Prisma.sql`"cursor" = ${cursor}`,
    Prisma.sql`"progress" = ${JSON.stringify(progress)}::jsonb`,
    Prisma.sql`"counts" = ${JSON.stringify(counts)}::jsonb`,
    Prisma.sql`"entries" = ${entries}`,
  ],
};

/** A stored job for the operator status. SQL converts the times to epoch milliseconds. */
interface ImportJobRow extends Omit<
  CatalogImportJob,
  'resumeAt' | 'createdAt' | 'finishedAt' | 'jobId'
> {
  id: string;
  resumeAt: number | null;
  createdAt: number;
  finishedAt: number | null;
}

/** Converts epoch milliseconds of the database to an ISO time. */
export function isoTime(milliseconds: number | null): string | null {
  return milliseconds === null ? null : new Date(milliseconds).toISOString();
}

/** Adds a queued job. An active job of the provider stays, and the function adds nothing. */
export async function insertImportJob(
  database: Pick<Prisma.TransactionClient, '$executeRaw'>,
  provider: string,
  kind: CatalogImportJobKind,
  { phase, cursor, progress }: ImportPosition,
): Promise<void> {
  await database.$executeRaw`
    INSERT INTO "CatalogImportJob" ("id", "provider", "kind", "state", "phase", "cursor", "progress")
    VALUES (${randomUUID()}::uuid, ${provider}, ${kind}, ${CatalogImportJobState.Queued},
      ${phase}, ${cursor}, ${JSON.stringify(progress)}::jsonb)
    ON CONFLICT ("provider") WHERE "state" IN ('queued', 'running') DO NOTHING`;
}

/** Returns the latest job of a provider, or null. */
export async function latestImportJob(
  database: PrismaClient,
  provider: string,
): Promise<CatalogImportJob | null> {
  const [row] = await database.$queryRaw<ImportJobRow[]>`
    SELECT "id", "provider", "kind", "state", "phase", "counts", "entries", "pauses", "error",
      CASE WHEN "state" = 'queued' AND "runAfter" > now()
        THEN (EXTRACT(EPOCH FROM "runAfter") * 1000)::float8 END AS "resumeAt",
      (EXTRACT(EPOCH FROM "createdAt") * 1000)::float8 AS "createdAt",
      (EXTRACT(EPOCH FROM "finishedAt") * 1000)::float8 AS "finishedAt"
    FROM "CatalogImportJob" j
    WHERE "provider" = ${provider}
    ORDER BY j."createdAt" DESC
    LIMIT 1`;

  if (!row) return null;

  const { id, resumeAt, createdAt, finishedAt, ...job } = row;

  return {
    jobId: id,
    ...job,
    resumeAt: isoTime(resumeAt),
    createdAt: new Date(createdAt).toISOString(),
    finishedAt: isoTime(finishedAt),
  };
}

/** Claims the ready job of a provider, or its running job with an expired lock. */
export function claimImportJob(database: PrismaClient, provider: string) {
  return claimJob<ClaimedImportJob, ImportProgress>(
    database,
    IMPORT_JOBS,
    Prisma.sql`"provider" = ${provider}`,
  );
}

/** Cancels the active job of a provider. Returns false when the provider has no active job. */
export async function cancelImportJob(database: PrismaClient, provider: string): Promise<boolean> {
  return (await cancelJob(database, IMPORT_JOBS, Prisma.sql`"provider" = ${provider}`)) > 0;
}
