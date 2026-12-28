import {
  Category,
  MARK_SESSION_MAX_ITEMS,
  MarkSubjectKind,
  type MarkSession,
  type MarkSessionItem,
  type MarkSessionMember,
} from '@filecab/contracts';
import { isWriteConflict } from '../database/write-conflict';
import type { PrismaClient } from '../generated/prisma/client';
import { markSessionFilterKey } from './mark-period';
import {
  MARK_SESSION_ATTEMPTS,
  MARK_SESSION_MAX_RANK,
  MARK_SESSION_PAGE_SIZE,
  MARK_SESSION_POOL_FACTOR,
  MARK_SESSION_TRANSACTION_MS,
  type MarkSessionFilter,
  type SessionMemberRow,
  type SessionQueueRow,
} from './model-mark-sessions';
import { orderSessionCandidates, type SessionCandidate } from './ordering';
import { SessionQueueStore } from './session-queue-store';

/** One eligible queue item of a session request, in the order of the queue from the position. */
interface SessionPoolItem {
  row: SessionQueueRow;
  item: MarkSessionItem;
}

/**
 * Tells whether a session transaction failed because of a parallel request: a write conflict, a
 * parallel first position of the filters, or a serialization failure of PostgreSQL.
 */
function isSessionConflict(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };

  return (
    isWriteConflict(error) ||
    code === 'P2002' ||
    (typeof message === 'string' && message.includes('could not serialize access'))
  );
}

/** Returns the session item key of a queue row. */
function itemKey(row: SessionQueueRow): string {
  return `${row.subjectKind}:${row.subjectId}`;
}

/** Returns the release decade of a year, for example 1990 for 1994. */
function decadeOf(year: number | null): number | null {
  return year === null ? null : Math.floor(year / 10) * 10;
}

/**
 * Returns the members of a franchise in the chronological order of the queue. A member is
 * eligible when it is out and has no private decision of the owner. A member that is not in the
 * catalog any more is left out.
 */
function franchiseMembers(
  row: SessionQueueRow,
  catalog: ReadonlyMap<string, SessionMemberRow>,
  decided: ReadonlySet<string>,
): MarkSessionMember[] {
  return row.memberIds.flatMap((id): MarkSessionMember[] => {
    const member = catalog.get(id);

    if (!member) return [];

    return [
      {
        catalogId: id,
        releaseState: member.releaseState,
        year: member.year,
        eligible: member.released && !decided.has(id),
      },
    ];
  });
}

/**
 * Tells whether a franchise can be in a session: it has an eligible member, and with a genre
 * filter one released member has the genre.
 */
function franchiseMatches(
  members: MarkSessionMember[],
  catalog: ReadonlyMap<string, SessionMemberRow>,
  genre: string | null,
): boolean {
  if (!members.some((member) => member.eligible)) return false;

  if (genre === null) return true;

  return members.some((member) => {
    const row = catalog.get(member.catalogId)!;

    return row.released && row.genreKeys.includes(genre);
  });
}

/**
 * Prepares the items of quick marking sessions from the current base queue: filters, exclusions,
 * member eligibility, the adaptive order and the queue position of each filter combination.
 */
export class MarkSessionService {
  constructor(private readonly database: PrismaClient) {}

  /**
   * Returns the next session of a filter combination and advances its queue position. One
   * RepeatableRead transaction locks the position and reads one build, so two parallel requests
   * of the same owner and filters get different items, and a new build cannot shorten a session.
   * A write conflict with a parallel request starts the transaction again.
   */
  async prepare(ownerId: string, filter: MarkSessionFilter): Promise<MarkSession> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.database.$transaction(
          (transaction) => this.prepareIn(new SessionQueueStore(transaction), ownerId, filter),
          {
            isolationLevel: 'RepeatableRead',
            maxWait: MARK_SESSION_TRANSACTION_MS,
            timeout: MARK_SESSION_TRANSACTION_MS,
          },
        );
      } catch (error) {
        if (attempt >= MARK_SESSION_ATTEMPTS || !isSessionConflict(error)) throw error;
      }
    }
  }

  /**
   * Prepares a session in a transaction. The session reads the queue after the position, then
   * wraps once to its start. The position moves to the last item before the first eligible item
   * that the session does not take, so the adaptive order never skips an item. TV series use the
   * base order only.
   */
  private async prepareIn(
    store: SessionQueueStore,
    ownerId: string,
    filter: MarkSessionFilter,
  ): Promise<MarkSession> {
    const filterKey = markSessionFilterKey(filter);
    const position = await store.lockPosition(ownerId, filterKey);
    const buildId = await store.currentBuildId();

    if (buildId === null) return { schemaVersion: 1, items: [], exhausted: true };

    const start = await store.startRank(position, buildId, filter.category);
    const pool = await this.pool(store, ownerId, buildId, filter, start);
    const outcomes = await store.outcomes(ownerId, buildId, filter.category);
    const watched = new Set(outcomes.watchedCatalogIds);
    const byKey = new Map(pool.map((entry) => [entry.item.key, entry]));
    // The base rank of the order is the place in the queue from the position, so the items before
    // the wrap come first.
    const candidates = pool.map(({ row, item }, index): SessionCandidate => ({
      key: item.key,
      catalogId: item.catalogId,
      baseRank: index + 1,
      year: item.year,
      decade: decadeOf(item.year),
      franchise: row.subjectKind === MarkSubjectKind.Franchise ? row.subjectId : null,
      isSequelOfWatched: row.predecessorIds.some((id) => watched.has(id)),
    }));
    const adaptive =
      filter.category === Category.Tv
        ? candidates
        : orderSessionCandidates(candidates, {
            watchedCatalogIds: watched,
            decidedCatalogIds: new Set(outcomes.decidedCatalogIds),
            decadeObservations: outcomes.decadeObservations,
          });
    const ordered = adaptive.slice(0, MARK_SESSION_MAX_ITEMS);
    const taken = new Set(ordered.map((candidate) => candidate.key));
    const untaken = pool.findIndex((entry) => !taken.has(entry.item.key));
    const last = pool[(untaken === -1 ? pool.length : untaken) - 1];

    if (last) await store.savePosition(ownerId, filterKey, last.row);

    return {
      schemaVersion: 1,
      items: ordered.map((candidate) => byKey.get(candidate.key)!.item),
      exhausted: untaken === -1,
    };
  }

  /**
   * Collects up to twice the session size of eligible items: the queue after the start rank, then
   * the queue up to the start rank. Fewer items mean that the queue has no other eligible items.
   */
  private async pool(
    store: SessionQueueStore,
    ownerId: string,
    buildId: string,
    filter: MarkSessionFilter,
    start: number,
  ): Promise<SessionPoolItem[]> {
    const size = MARK_SESSION_MAX_ITEMS * MARK_SESSION_POOL_FACTOR;
    const pool: SessionPoolItem[] = [];
    const segments: [number, number][] = [
      [start, MARK_SESSION_MAX_RANK],
      [0, start],
    ];

    for (const [from, upTo] of segments) {
      let after = from;

      while (pool.length < size && after < upTo) {
        const rows = await store.page(
          ownerId,
          buildId,
          filter,
          after,
          upTo,
          MARK_SESSION_PAGE_SIZE,
        );

        pool.push(...(await this.eligible(store, ownerId, rows, filter)));

        if (rows.length < MARK_SESSION_PAGE_SIZE) break;

        after = rows[rows.length - 1]!.rank;
      }
    }

    return pool.slice(0, size);
  }

  /** Builds the session items of a page and leaves out the franchises without a match. */
  private async eligible(
    store: SessionQueueStore,
    ownerId: string,
    rows: SessionQueueRow[],
    filter: MarkSessionFilter,
  ): Promise<SessionPoolItem[]> {
    const memberIds = [...new Set(rows.flatMap((row) => row.memberIds))];
    const catalogRows = await store.members(memberIds);
    const decided = await store.decidedTitles(ownerId, memberIds);
    const catalog = new Map(catalogRows.map((member) => [member.id, member]));

    return rows.flatMap((row): SessionPoolItem[] => {
      const franchise = row.subjectKind === MarkSubjectKind.Franchise;
      const members = franchise ? franchiseMembers(row, catalog, decided) : [];

      if (franchise && !franchiseMatches(members, catalog, filter.genre)) return [];

      const item: MarkSessionItem = {
        key: itemKey(row),
        subjectKind: row.subjectKind,
        subjectId: row.subjectId,
        catalogId: row.catalogId,
        members,
        releaseState: row.releaseState,
        year: row.year,
      };

      return [{ row, item }];
    });
  }
}
