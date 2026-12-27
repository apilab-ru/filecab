import {
  ApiErrorCode,
  CATALOG_MATCH_MAX_ENTRIES,
  CatalogMatchJobState,
  type CatalogMatchItem,
  type CatalogMatchJob,
  type CatalogMatchPause,
  type CatalogMatchStatus,
  type CatalogMatchTarget,
  type Category,
  type ServerEntry,
} from '@filecab/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CATALOG_DEFAULT_PROVIDERS, CatalogSearchService } from '../catalog/catalog-search.service';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';

/** Job states that can still change. */
const ACTIVE_STATES = [CatalogMatchJobState.Queued, CatalogMatchJobState.Running];

/** The columns of a job row that the client form needs. */
interface MatchJobRow {
  id: string;
  provider: string;
  state: string;
  entryIds: unknown;
  cursor: number;
  counts: unknown;
  items: unknown;
  pause: string | null;
  runAfter: Date;
  createdAt: Date;
  finishedAt: Date | null;
}

/** Returns true for a Prisma unique constraint failure. */
function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'P2002');
}

/** Reports a job that would exceed the entry limit. */
function tooManyEntries(): ApiException {
  return new ApiException(400, ApiErrorCode.ValidationError, 'Too many entries');
}

/**
 * Removes the items of the given entries and their counts. Returns null when no item matches.
 */
function withoutEntries(
  row: MatchJobRow,
  entryIds: ReadonlySet<string>,
): Pick<MatchJobRow, 'items' | 'counts'> | null {
  const items = row.items as CatalogMatchItem[];
  const kept = items.filter((item) => !entryIds.has(item.entryId.toLowerCase()));

  if (kept.length === items.length) return null;

  const counts = { ...(row.counts as CatalogMatchJob['counts']) };

  for (const item of items) {
    if (!entryIds.has(item.entryId.toLowerCase())) continue;

    const count = (counts[item.outcome] ?? 0) - 1;

    if (count > 0) counts[item.outcome] = count;
    else delete counts[item.outcome];
  }

  return { items: kept, counts };
}

/** Converts a job row to its client form. */
export function publicMatchJob(row: MatchJobRow): CatalogMatchJob {
  const waiting = row.state === CatalogMatchJobState.Queued && row.pause !== null;

  return {
    jobId: row.id,
    provider: row.provider,
    state: row.state as CatalogMatchJobState,
    progress: { done: row.cursor, total: (row.entryIds as string[]).length },
    counts: row.counts as CatalogMatchJob['counts'],
    items: row.items as CatalogMatchItem[],
    pause: waiting ? (row.pause as CatalogMatchPause) : null,
    resumeAt: waiting ? row.runAfter.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

/**
 * Starts, reads and stops the catalog data jobs of an account. Each provider has its own job,
 * so a provider limit or failure does not stop the entries of another provider. The runner
 * does the work.
 */
@Injectable()
export class CatalogMatchService {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly database: PrismaClient,
    @Inject(CatalogSearchService) private readonly catalog: CatalogSearchService,
  ) {}

  /** Returns the enabled default provider of a category, or null. */
  private providerOf(category: Category): string | null {
    const provider = CATALOG_DEFAULT_PROVIDERS[category];
    const enabled = this.catalog
      .capabilities()
      .providers.some((item) => item.provider === provider && item.categories.includes(category));

    return enabled ? provider : null;
  }

  /**
   * Returns the latest job of each provider. The report of a job does not show entries that the
   * owner deleted. A finished job also loses them in the database. The runner writes the items
   * of an active job, so an active job keeps them until it ends.
   */
  async status(ownerId: string): Promise<CatalogMatchStatus> {
    const rows = await this.database.$queryRaw<MatchJobRow[]>`
      SELECT DISTINCT ON ("provider") "id", "provider", "state", "entryIds", "cursor", "counts",
        "items", "pause", "runAfter", "createdAt", "finishedAt"
      FROM "CatalogMatchJob"
      WHERE "ownerId" = ${ownerId}::uuid
      ORDER BY "provider", "createdAt" DESC`;
    const deleted = await this.deletedEntries(ownerId, rows);
    const jobs: CatalogMatchJob[] = [];

    for (const row of rows) {
      const pruned = withoutEntries(row, deleted);

      if (pruned && !ACTIVE_STATES.includes(row.state as CatalogMatchJobState))
        await this.database.catalogMatchJob.updateMany({
          where: { id: row.id, state: { notIn: ACTIVE_STATES } },
          data: { items: pruned.items as object[], counts: pruned.counts as object },
        });

      jobs.push(publicMatchJob(pruned ? { ...row, ...pruned } : row));
    }

    return { schemaVersion: 1, jobs };
  }

  /**
   * Adds the given entries, or all active entries without a catalog item, to the job of the
   * default provider of their category. Entries of a provider with an active job join it.
   * Given entries can still be on their way from a device, so their category comes from the
   * client until the server has the entry; the runner waits for them.
   */
  async start(ownerId: string, entries?: CatalogMatchTarget[]): Promise<CatalogMatchStatus> {
    const groups = new Map<string, string[]>();
    const add = (entryId: string, category: Category) => {
      const provider = this.providerOf(category);

      if (!provider) return;

      groups.set(provider, [...(groups.get(provider) ?? []), entryId]);
    };

    if (entries) {
      const targets = new Map<string, Category>();

      for (const entry of entries)
        if (!targets.has(entry.entryId.toLowerCase()))
          targets.set(entry.entryId.toLowerCase(), entry.category);

      const rows = await this.database.libraryEntry.findMany({
        where: { ownerId, id: { in: [...targets.keys()] } },
        select: { id: true, document: true },
      });
      const known = new Map(
        rows.map((row) => [row.id, (row.document as unknown as ServerEntry).category]),
      );

      for (const [entryId, category] of targets) add(entryId, known.get(entryId) ?? category);
    } else {
      const rows = await this.database.libraryEntry.findMany({
        where: { ownerId, deleted: false, catalogId: null },
        select: { id: true, document: true },
      });

      for (const row of rows) add(row.id, (row.document as unknown as ServerEntry).category);
    }

    if ([...groups.values()].some((ids) => ids.length > CATALOG_MATCH_MAX_ENTRIES))
      throw tooManyEntries();

    for (const [provider, ids] of groups) await this.enqueue(ownerId, provider, ids);

    return this.status(ownerId);
  }

  /** Stops the active jobs. Linked entries stay linked. */
  async stop(ownerId: string): Promise<CatalogMatchStatus> {
    await this.database.catalogMatchJob.updateMany({
      where: { ownerId, state: { in: ACTIVE_STATES } },
      data: { state: CatalogMatchJobState.Cancelled, finishedAt: new Date(), lockedUntil: null },
    });

    return this.status(ownerId);
  }

  /** Returns the lowercase IDs of the deleted entries that the job reports name. */
  private async deletedEntries(ownerId: string, rows: MatchJobRow[]): Promise<Set<string>> {
    const ids = [
      ...new Set(
        rows.flatMap((row) =>
          (row.items as CatalogMatchItem[]).map((item) => item.entryId.toLowerCase()),
        ),
      ),
    ];

    if (!ids.length) return new Set();

    const entries = await this.database.libraryEntry.findMany({
      where: { ownerId, deleted: true, id: { in: ids } },
      select: { id: true },
    });

    return new Set(entries.map((entry) => entry.id.toLowerCase()));
  }

  /**
   * Adds entries to the active job of a provider, or creates the job. The row lock keeps the
   * list consistent with the runner; a concurrent create is retried once.
   */
  private async enqueue(ownerId: string, provider: string, ids: string[]): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.database.$transaction(async (tx) => {
          const [active] = await tx.$queryRaw<Array<{ id: string; entryIds: string[] }>>`
            SELECT "id", "entryIds" FROM "CatalogMatchJob"
            WHERE "ownerId" = ${ownerId}::uuid AND "provider" = ${provider}
              AND "state" IN ('queued', 'running')
            FOR UPDATE`;

          if (active) {
            const known = new Set(active.entryIds);
            const added = ids.filter((id) => !known.has(id));

            if (!added.length) return;

            if (active.entryIds.length + added.length > CATALOG_MATCH_MAX_ENTRIES)
              throw tooManyEntries();

            await tx.catalogMatchJob.update({
              where: { id: active.id },
              data: { entryIds: [...active.entryIds, ...added], enqueuedAt: new Date() },
            });

            return;
          }

          await tx.catalogMatchJob.create({
            data: {
              id: randomUUID(),
              ownerId,
              provider,
              state: CatalogMatchJobState.Queued,
              entryIds: ids,
              counts: {},
              items: [],
            },
          });
        });

        return;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;

        if (attempt > 0)
          throw new ApiException(409, ApiErrorCode.Conflict, 'A catalog data job is starting');
      }
    }
  }
}
