import {
  Category,
  MarkDecisionKind,
  MarkSubjectKind,
  QuickMarkingJobKind,
  QuickMarkingJobState,
  Status,
} from '@filecab/contracts';
import { Prisma, type MarkQueuePosition } from '../generated/prisma/client';
import type { DecadeObservation } from './ordering';
import { markPeriodYears } from './mark-period';
import type { MarkSessionFilter, SessionMemberRow, SessionQueueRow } from './model-mark-sessions';

/** The library statuses that count as Seen: Watched and Watching. */
const MARK_SESSION_SEEN_STATUSES: readonly string[] = [Status.Complete, Status.Process];

/**
 * Tells in SQL whether the catalog item `c` is out: not announced and not in the future. The queue
 * build uses the same rule.
 */
export const MARK_SESSION_RELEASED_SQL = Prisma.sql`(c."releaseState" IS DISTINCT FROM 'announced'
  AND CASE
    WHEN c."releaseDate" IS NOT NULL THEN c."releaseDate" <= (now() AT TIME ZONE 'UTC')::date
    WHEN c."year" IS NOT NULL THEN c."year" <= EXTRACT(YEAR FROM now() AT TIME ZONE 'UTC')
    ELSE TRUE END)`;

/** The owner data that the adaptive order uses. */
export interface SessionOwnerOutcomes {
  watchedCatalogIds: string[];
  decidedCatalogIds: string[];
  decadeObservations: DecadeObservation[];
}

/** Returns the SQL condition of the period, genre and country filters on the queue row `q`. */
function filterCondition(filter: MarkSessionFilter): Prisma.Sql {
  const conditions: Prisma.Sql[] = [];
  const years = markPeriodYears(filter.period);

  if (years?.from != null) conditions.push(Prisma.sql`q."year" >= ${years.from}`);

  if (years?.to != null) conditions.push(Prisma.sql`q."year" <= ${years.to}`);

  if (filter.genre !== null) conditions.push(Prisma.sql`${filter.genre} = ANY(q."genreKeys")`);

  if (filter.country !== null)
    conditions.push(Prisma.sql`${filter.country} = ANY(q."productionCountries")`);

  return conditions.length ? Prisma.join(conditions, ' AND ') : Prisma.sql`TRUE`;
}

/**
 * Reads and writes the session data of the current base queue in one transaction of a session
 * request. Each read that has owner data takes the owner from the credential.
 */
export class SessionQueueStore {
  constructor(private readonly database: Prisma.TransactionClient) {}

  /** Returns the ID of the current base queue: the last succeeded queue build, or null. */
  async currentBuildId(): Promise<string | null> {
    const job = await this.database.quickMarkingJob.findFirst({
      where: { job: QuickMarkingJobKind.QueueBuild, state: QuickMarkingJobState.Succeeded },
      orderBy: [{ finishedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      select: { id: true },
    });

    return job?.id ?? null;
  }

  /**
   * Locks the queue position of a filter combination until the end of the transaction. Call it
   * first in the transaction: a parallel request of the same owner and filters waits, then fails
   * with a write conflict and starts again with the new position.
   */
  lockPosition(ownerId: string, filterKey: string): Promise<MarkQueuePosition> {
    return this.database.markQueuePosition.upsert({
      where: { ownerId_filterKey: { ownerId, filterKey } },
      create: { ownerId, filterKey },
      update: { updatedAt: new Date() },
    });
  }

  /**
   * Returns the base rank after which the next session starts. A stored subject that is in the
   * current queue gives its new rank. Else the stored rank stays.
   */
  async startRank(
    position: MarkQueuePosition,
    buildId: string,
    category: Category,
  ): Promise<number> {
    if (position.subjectKind && position.subjectId) {
      const row = await this.database.markQueueItem.findUnique({
        where: {
          buildId_subjectKind_subjectId: {
            buildId,
            subjectKind: position.subjectKind,
            subjectId: position.subjectId,
          },
        },
        select: { rank: true, category: true },
      });

      if (row?.category === category) return row.rank;
    }

    return position.rank;
  }

  /** Stores the queue position of a filter combination: the last item that a session took. */
  async savePosition(ownerId: string, filterKey: string, row: SessionQueueRow): Promise<void> {
    const position = { rank: row.rank, subjectKind: row.subjectKind, subjectId: row.subjectId };
    await this.database.markQueuePosition.update({
      where: { ownerId_filterKey: { ownerId, filterKey } },
      data: position,
    });
  }

  /**
   * Reads one page of queue rows with a base rank in `(after, upTo]`, in base order. It applies
   * the filters of the tile and leaves out the owner's library entries and private decisions and
   * the franchises with a library entry of any member. An anime franchise with one title is a title
   * tile, so a decision or a library entry of its franchise also leaves it out.
   */
  page(
    ownerId: string,
    buildId: string,
    filter: MarkSessionFilter,
    after: number,
    upTo: number,
    limit: number,
  ): Promise<SessionQueueRow[]> {
    return this.database.$queryRaw<SessionQueueRow[]>`
      SELECT q."rank", q."subjectKind", q."subjectId", q."catalogId"::text AS "catalogId",
        q."memberIds"::text[] AS "memberIds", q."year", q."releaseState",
        q."predecessorIds"::text[] AS "predecessorIds"
      FROM "MarkQueueItem" q
      WHERE q."buildId" = ${buildId}::uuid AND q."category" = ${filter.category}
        AND q."rank" > ${after} AND q."rank" <= ${upTo} AND ${filterCondition(filter)}
        AND NOT EXISTS (
          SELECT 1 FROM "MarkDecision" d
          WHERE d."ownerId" = ${ownerId}::uuid AND d."subjectKind" = q."subjectKind"
            AND d."subjectId" = q."subjectId" AND d."decision" IS NOT NULL)
        AND NOT (q."category" = ${Category.Anime} AND q."subjectKind" = ${MarkSubjectKind.Title}
          AND EXISTS (
            SELECT 1 FROM "CatalogItem" c
            WHERE c."id" = q."catalogId" AND c."franchise" IS NOT NULL AND (
              EXISTS (
                SELECT 1 FROM "MarkDecision" d
                WHERE d."ownerId" = ${ownerId}::uuid
                  AND d."subjectKind" = ${MarkSubjectKind.Franchise}
                  AND d."subjectId" = c."franchise" AND d."decision" IS NOT NULL)
              OR EXISTS (
                SELECT 1 FROM "LibraryEntry" e JOIN "CatalogItem" m ON m."id" = e."catalogId"
                WHERE e."ownerId" = ${ownerId}::uuid AND NOT e."deleted"
                  AND m."franchise" = c."franchise"))))
        AND (
          (q."subjectKind" = ${MarkSubjectKind.Title} AND NOT EXISTS (
            SELECT 1 FROM "LibraryEntry" e
            WHERE e."ownerId" = ${ownerId}::uuid AND NOT e."deleted"
              AND e."catalogId" = q."catalogId"))
          OR (q."subjectKind" = ${MarkSubjectKind.Franchise} AND NOT EXISTS (
            SELECT 1 FROM "LibraryEntry" e JOIN "CatalogItem" c ON c."id" = e."catalogId"
            WHERE e."ownerId" = ${ownerId}::uuid AND NOT e."deleted"
              AND c."franchise" = q."subjectId")))
      ORDER BY q."rank"
      LIMIT ${limit}`;
  }

  /** Reads the catalog items of franchise members with the database release check. */
  members(ids: readonly string[]): Promise<SessionMemberRow[]> {
    if (!ids.length) return Promise.resolve([]);

    return this.database.$queryRaw<SessionMemberRow[]>`
      SELECT c."id"::text AS "id", c."year", c."releaseState", c."genreKeys",
        ${MARK_SESSION_RELEASED_SQL} AS "released"
      FROM "CatalogItem" c
      WHERE c."id" = ANY(${ids}::uuid[])`;
  }

  /** Returns the catalog IDs of the titles with a private decision of the owner. */
  async decidedTitles(ownerId: string, ids: readonly string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();

    const rows = await this.database.markDecision.findMany({
      where: {
        ownerId,
        subjectKind: MarkSubjectKind.Title,
        subjectId: { in: [...ids] },
        decision: { not: null },
      },
      select: { subjectId: true },
    });

    return new Set(rows.map((row) => row.subjectId));
  }

  /**
   * Reads the owner's outcomes in one category for the adaptive order: the Watched and Watching
   * titles, the titles with an entry or a decision, and the Seen and Not seen counts by decade. A
   * Not seen franchise uses the year of its tile in the current queue, also when it is a title tile.
   */
  async outcomes(
    ownerId: string,
    buildId: string,
    category: Category,
  ): Promise<SessionOwnerOutcomes> {
    const entries = await this.database.$queryRaw<
      { catalogId: string; status: string | null; year: number | null }[]
    >`
        SELECT e."catalogId"::text AS "catalogId", e."document" ->> 'status' AS "status", c."year"
        FROM "LibraryEntry" e JOIN "CatalogItem" c ON c."id" = e."catalogId"
        WHERE e."ownerId" = ${ownerId}::uuid AND NOT e."deleted" AND c."category" = ${category}`;
    const decisions = await this.database.$queryRaw<
      { subjectKind: string; subjectId: string; decision: string; year: number | null }[]
    >`
        SELECT d."subjectKind", d."subjectId", d."decision",
          CASE WHEN d."subjectKind" = ${MarkSubjectKind.Title} THEN c."year" ELSE q."year" END
            AS "year"
        FROM "MarkDecision" d
        LEFT JOIN "CatalogItem" c
          ON d."subjectKind" = ${MarkSubjectKind.Title} AND c."id"::text = d."subjectId"
        LEFT JOIN LATERAL (
          SELECT t."category", t."year" FROM "MarkQueueItem" t
          WHERE d."subjectKind" = ${MarkSubjectKind.Franchise} AND t."buildId" = ${buildId}::uuid
            AND t."subjectKind" = d."subjectKind" AND t."subjectId" = d."subjectId"
          UNION ALL
          SELECT t."category", t."year" FROM "CatalogItem" m JOIN "MarkQueueItem" t
            ON t."buildId" = ${buildId}::uuid AND t."subjectKind" = ${MarkSubjectKind.Title}
              AND t."subjectId" = m."id"::text
          WHERE d."subjectKind" = ${MarkSubjectKind.Franchise} AND m."franchise" = d."subjectId"
            AND m."category" = ${Category.Anime}
          LIMIT 1) q ON TRUE
        WHERE d."ownerId" = ${ownerId}::uuid AND d."decision" IS NOT NULL
          AND COALESCE(c."category", q."category") = ${category}`;
    const decades = new Map<number, DecadeObservation>();

    /** Counts one outcome in the decade of its year. */
    const count = (year: number | null, field: 'seen' | 'notSeen'): void => {
      if (year === null) return;

      const decade = Math.floor(year / 10) * 10;
      const observation = decades.get(decade) ?? { decade, seen: 0, notSeen: 0 };
      observation[field] += 1;
      decades.set(decade, observation);
    };
    const watched = entries.filter((row) => MARK_SESSION_SEEN_STATUSES.includes(row.status ?? ''));

    for (const row of watched) count(row.year, 'seen');

    for (const row of decisions) {
      if (row.decision === MarkDecisionKind.Skipped) count(row.year, 'notSeen');
    }

    return {
      watchedCatalogIds: watched.map((row) => row.catalogId),
      decidedCatalogIds: [
        ...entries.map((row) => row.catalogId),
        ...decisions
          .filter((row) => row.subjectKind === MarkSubjectKind.Title)
          .map((row) => row.subjectId),
      ],
      decadeObservations: [...decades.values()],
    };
  }
}
