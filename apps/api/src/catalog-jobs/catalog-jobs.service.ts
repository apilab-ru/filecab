import {
  ApiErrorCode,
  CatalogImportJobState,
  CatalogJobType,
  type CatalogImportQueue,
  type CatalogImportQueueCategory,
  type CatalogJobDaily,
  type CatalogJobDay,
  type CatalogJobHistory,
  type CatalogJobHistoryItem,
} from '@filecab/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { TMDB_KIND_CATEGORIES } from '../catalog-import/models/tmdb-import';
import { CatalogImportEntryState } from '../catalog-import/models/catalog-import-entry-state';
import { DATABASE_CLIENT } from '../database/database.token';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import type { CatalogJobDailyQueryDto, CatalogJobHistoryQueryDto } from './catalog-jobs.dto';

const JOB_TABLES: Readonly<Record<CatalogJobType, Prisma.Sql>> = {
  [CatalogJobType.Import]: Prisma.sql`"CatalogImportJob"`,
  [CatalogJobType.Refresh]: Prisma.sql`"CatalogRefreshJob"`,
  [CatalogJobType.Enrichment]: Prisma.sql`"CatalogEnrichmentJob"`,
  [CatalogJobType.QuickMarking]: Prisma.sql`"QuickMarkingJob"`,
};

/**
 * The column that the `provider` filter reads. A quick marking job has a `job` value instead of a
 * provider. See specs/admin-panel.md#feature-jobs.
 */
const PROVIDER_COLUMNS: Readonly<Record<CatalogJobType, Prisma.Sql>> = {
  [CatalogJobType.Import]: Prisma.sql`"provider"`,
  [CatalogJobType.Refresh]: Prisma.sql`"provider"`,
  [CatalogJobType.Enrichment]: Prisma.sql`"provider"`,
  [CatalogJobType.QuickMarking]: Prisma.sql`"job"`,
};

/** The job card columns that only some job types have. */
const JOB_COLUMNS: Readonly<Record<CatalogJobType, Prisma.Sql>> = {
  [CatalogJobType.Import]: Prisma.sql`"kind", "phase", "error",`,
  [CatalogJobType.Refresh]: Prisma.empty,
  [CatalogJobType.Enrichment]: Prisma.sql`"error",`,
  [CatalogJobType.QuickMarking]: Prisma.sql`"error",`,
};

/** The queue states that the queue counts show. */
const QUEUE_STATE_FIELDS: Partial<Record<string, 'pending' | 'imported' | 'skipped' | 'missing'>> =
  {
    [CatalogImportEntryState.Pending]: 'pending',
    [CatalogImportEntryState.Imported]: 'imported',
    [CatalogImportEntryState.Skipped]: 'skipped',
    [CatalogImportEntryState.Missing]: 'missing',
  };

const CURSOR_PATTERN = /^(\d{1,13})_([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})$/;

/** A stored job of the history. SQL converts the times to epoch milliseconds. */
interface HistoryRow {
  id: string;
  resumeAt: number | null;
  createdAt: number;
  finishedAt: number | null;
}

/** The position of the last job of a page. */
interface HistoryPosition {
  createdAt: string;
  id: string;
}

/** Encodes the position of the last job of a page. */
function encodeCursor({ createdAt, id }: HistoryRow): string {
  return Buffer.from(`${Math.round(createdAt)}_${id}`).toString('base64url');
}

/** Reads a cursor. A value that the server did not make is a validation error. */
function decodeCursor(cursor: string): HistoryPosition {
  const match = CURSOR_PATTERN.exec(Buffer.from(cursor, 'base64url').toString());

  if (!match) throw invalidField('cursor');

  return { createdAt: new Date(Number(match[1])).toISOString(), id: match[2]! };
}

/** Builds the error of a query field that the DTO cannot check alone. */
function invalidField(field: string): ApiException {
  return new ApiException(400, ApiErrorCode.ValidationError, 'Request validation failed', false, [
    { path: [field], message: 'Invalid field' },
  ]);
}

/** Converts a stored job to its history item. */
function toHistoryItem(row: HistoryRow): CatalogJobHistoryItem {
  const { id, resumeAt, createdAt, finishedAt, ...job } = row;

  return {
    ...job,
    jobId: id,
    resumeAt: resumeAt === null ? null : new Date(resumeAt).toISOString(),
    createdAt: new Date(createdAt).toISOString(),
    finishedAt: finishedAt === null ? null : new Date(finishedAt).toISOString(),
    durationSeconds: finishedAt === null ? null : (finishedAt - createdAt) / 1000,
  } as CatalogJobHistoryItem;
}

/** Returns a count of zero for each job state. */
function emptyStates(): Record<CatalogImportJobState, number> {
  return Object.fromEntries(
    Object.values(CatalogImportJobState).map((state) => [state, 0]),
  ) as Record<CatalogImportJobState, number>;
}

/** Reads the job history and the import queue for catalog operators. It changes nothing. */
@Injectable()
export class CatalogJobsService {
  constructor(@Inject(DATABASE_CLIENT) private readonly database: PrismaClient) {}

  /** Counts the queue titles of a provider by category. */
  async importQueue(provider: string): Promise<CatalogImportQueue> {
    const groups = await this.database.catalogImportEntry.groupBy({
      by: ['category', 'state', 'newRelease'],
      where: { source: provider },
      _count: true,
    });
    const categories = Object.values(TMDB_KIND_CATEGORIES).map((category) => {
      const counts: CatalogImportQueueCategory = {
        category,
        pending: 0,
        imported: 0,
        skipped: 0,
        missing: 0,
        newReleasePending: 0,
      };

      for (const group of groups.filter((item) => item.category === category)) {
        const field = QUEUE_STATE_FIELDS[group.state];

        if (field) counts[field] += group._count;

        if (field === 'pending' && group.newRelease) counts.newReleasePending += group._count;
      }

      return counts;
    });

    return { schemaVersion: 1, provider, categories };
  }

  /** Returns one page of jobs, newest first. The key `(createdAt, id)` orders them. */
  async history(query: CatalogJobHistoryQueryDto): Promise<CatalogJobHistory> {
    const { type, provider, kind, state, limit, cursor } = query;

    if (kind && type !== CatalogJobType.Import) throw invalidField('kind');

    const conditions = [Prisma.sql`TRUE`];

    if (provider) conditions.push(Prisma.sql`${PROVIDER_COLUMNS[type]} = ${provider}`);

    if (kind) conditions.push(Prisma.sql`"kind" = ${kind}`);

    if (state) conditions.push(Prisma.sql`"state" = ${state}`);

    if (cursor) {
      const after = decodeCursor(cursor);
      conditions.push(
        Prisma.sql`("createdAt", "id") < (${after.createdAt}::timestamptz, ${after.id}::uuid)`,
      );
    }

    const rows = await this.database.$queryRaw<HistoryRow[]>`
      SELECT "id", ${PROVIDER_COLUMNS[type]}, "state", "counts", "entries", "pauses", ${JOB_COLUMNS[type]}
        CASE WHEN "state" = 'queued' AND "runAfter" > now()
          THEN (EXTRACT(EPOCH FROM "runAfter") * 1000)::float8 END AS "resumeAt",
        (EXTRACT(EPOCH FROM "createdAt") * 1000)::float8 AS "createdAt",
        (EXTRACT(EPOCH FROM "finishedAt") * 1000)::float8 AS "finishedAt"
      FROM ${JOB_TABLES[type]} j
      WHERE ${Prisma.join(conditions, ' AND ')}
      ORDER BY j."createdAt" DESC, j."id" DESC
      LIMIT ${limit + 1}`;
    const page = rows.slice(0, limit);

    return {
      schemaVersion: 1,
      items: page.map(toHistoryItem),
      nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]!) : null,
    };
  }

  /** Sums the jobs of each UTC day of the period. A job counts on the day of `createdAt`. */
  async daily({ type, provider, days }: CatalogJobDailyQueryDto): Promise<CatalogJobDaily> {
    const byProvider = provider
      ? Prisma.sql`AND ${PROVIDER_COLUMNS[type]} = ${provider}`
      : Prisma.empty;
    const rows = await this.database.$queryRaw<CatalogJobDay[]>`
      WITH period AS (
        SELECT (now() AT TIME ZONE 'UTC')::date - "age" AS "day"
        FROM generate_series(0, ${days}::int - 1) AS "age"
      ),
      jobs AS (
        SELECT ("createdAt" AT TIME ZONE 'UTC')::date AS "day", "state", "counts", "entries",
          "pauses", EXTRACT(EPOCH FROM "finishedAt" - "createdAt") AS "duration"
        FROM ${JOB_TABLES[type]}
        WHERE "createdAt" >= (SELECT min("day")::timestamp AT TIME ZONE 'UTC' FROM period)
          ${byProvider}
      ),
      totals AS (
        SELECT "day", count(*) AS "runs", sum("entries") AS "entries", sum("pauses") AS "pauses",
          sum("duration") AS "duration"
        FROM jobs GROUP BY "day"
      ),
      states AS (
        SELECT "day", jsonb_object_agg("state", "total") AS "states"
        FROM (SELECT "day", "state", count(*) AS "total" FROM jobs GROUP BY "day", "state") s
        GROUP BY "day"
      ),
      outcomes AS (
        SELECT "day", jsonb_object_agg("key", "total") AS "counts"
        FROM (
          SELECT "day", "key", sum("value"::numeric) AS "total"
          FROM jobs, jsonb_each_text("counts") GROUP BY "day", "key"
        ) o
        GROUP BY "day"
      )
      SELECT to_char(p."day", 'YYYY-MM-DD') AS "date",
        COALESCE(t."runs", 0)::int AS "runs",
        COALESCE(s."states", '{}'::jsonb) AS "states",
        COALESCE(o."counts", '{}'::jsonb) AS "counts",
        COALESCE(t."entries", 0)::float8 AS "entries",
        COALESCE(t."pauses", 0)::float8 AS "pauses",
        COALESCE(t."duration", 0)::float8 AS "durationSeconds"
      FROM period p
      LEFT JOIN totals t USING ("day")
      LEFT JOIN states s USING ("day")
      LEFT JOIN outcomes o USING ("day")
      ORDER BY p."day"`;

    return {
      schemaVersion: 1,
      days: rows.map((row) => ({ ...row, states: { ...emptyStates(), ...row.states } })),
    };
  }
}
