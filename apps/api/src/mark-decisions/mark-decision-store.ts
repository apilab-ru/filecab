import {
  ApiErrorCode,
  MARK_DECISION_MAX_PER_OWNER,
  MarkDecisionRejection,
  MarkSubjectKind,
  type MarkDecision,
  type MarkDecisionKind,
  type MarkDecisionRejected,
  type MarkDecisionWrite,
  type MarkDecisionWriteResponse,
} from '@filecab/contracts';
import type { Prisma, PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';

/** One stored decision row, also a tombstone. */
interface StoredDecision {
  subjectKind: string;
  subjectId: string;
  decision: string | null;
  updatedAt: Date;
}

/** Builds the map key of a subject. */
function subjectKey(subjectKind: string, subjectId: string): string {
  return `${subjectKind}:${subjectId}`;
}

/** Converts a stored row to a write of the contract. */
function storedWrite(row: StoredDecision): MarkDecisionWrite {
  return {
    subjectKind: row.subjectKind as MarkSubjectKind,
    subjectId: row.subjectId,
    decision: row.decision as MarkDecisionKind | null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Normalizes the writes of a request: lowercase catalog IDs. The device time stays in the contract,
 * but the server ignores it and sets its own time. Two writes of one key in one request are a
 * validation error.
 */
export function normalizeMarkDecisionWrites(writes: MarkDecisionWrite[]): MarkDecisionWrite[] {
  const seen = new Set<string>();

  return writes.map((write, index) => {
    const subjectId =
      write.subjectKind === MarkSubjectKind.Title ? write.subjectId.toLowerCase() : write.subjectId;
    const key = subjectKey(write.subjectKind, subjectId);

    if (seen.has(key))
      throw new ApiException(
        400,
        ApiErrorCode.ValidationError,
        'Request validation failed',
        false,
        [{ path: ['decisions', index], message: 'Invalid field' }],
      );

    seen.add(key);

    return { ...write, subjectId };
  });
}

/** Selects the rows of the given keys of an owner. */
function keyFilter(ownerId: string, writes: MarkDecisionWrite[]): Prisma.MarkDecisionWhereInput {
  return {
    ownerId,
    OR: Object.values(MarkSubjectKind).map((subjectKind) => ({
      subjectKind,
      subjectId: {
        in: writes
          .filter((write) => write.subjectKind === subjectKind)
          .map((write) => write.subjectId),
      },
    })),
  };
}

/** Reads the stored rows of the written keys, also the tombstones. */
async function storedDecisions(
  tx: Prisma.TransactionClient,
  ownerId: string,
  writes: MarkDecisionWrite[],
): Promise<Map<string, StoredDecision>> {
  const rows = await tx.markDecision.findMany({
    where: keyFilter(ownerId, writes),
    select: { subjectKind: true, subjectId: true, decision: true, updatedAt: true },
  });

  return new Map(rows.map((row) => [subjectKey(row.subjectKind, row.subjectId), row]));
}

/**
 * Finds the written subjects that conflict with an active library entry: an entry of the title, or
 * an entry of a member of the franchise.
 */
async function activeSubjects(
  tx: Prisma.TransactionClient,
  ownerId: string,
  writes: MarkDecisionWrite[],
): Promise<Set<string>> {
  const setting = writes.filter((write) => write.decision !== null);
  const titleIds = setting
    .filter((write) => write.subjectKind === MarkSubjectKind.Title)
    .map((write) => write.subjectId);
  const franchiseKeys = setting
    .filter((write) => write.subjectKind === MarkSubjectKind.Franchise)
    .map((write) => write.subjectId);

  if (!titleIds.length && !franchiseKeys.length) return new Set();

  const rows = await tx.$queryRaw<Array<{ kind: string; id: string }>>`
    SELECT 'title' AS "kind", e."catalogId"::text AS "id"
    FROM "LibraryEntry" e
    WHERE e."ownerId" = ${ownerId}::uuid
      AND NOT e."deleted"
      AND e."catalogId" = ANY(${titleIds}::uuid[])
    UNION
    SELECT 'franchise' AS "kind", c."franchise" AS "id"
    FROM "LibraryEntry" e
    JOIN "CatalogItem" c ON c."id" = e."catalogId"
    WHERE e."ownerId" = ${ownerId}::uuid
      AND NOT e."deleted"
      AND c."franchise" = ANY(${franchiseKeys}::text[])`;

  return new Set(rows.map((row) => subjectKey(row.kind, row.id)));
}

/** Counts the current decisions of an owner. Tombstones do not count. */
async function decisionCount(tx: Prisma.TransactionClient, ownerId: string): Promise<number> {
  return tx.markDecision.count({ where: { ownerId, decision: { not: null } } });
}

/**
 * Applies normalized decision writes in the owner transaction of the library. The last accepted
 * write wins, and each accepted change gets the server time. A write of the stored value changes
 * nothing, so a retry is a no-op. A skip or unsure write that conflicts with an active library
 * entry is rejected whatever its time; a clear never conflicts. A result over the per-owner limit
 * fails the whole write and changes nothing.
 */
export async function applyMarkDecisionWrites(
  tx: Prisma.TransactionClient,
  ownerId: string,
  writes: MarkDecisionWrite[],
): Promise<MarkDecisionWriteResponse> {
  const stored = await storedDecisions(tx, ownerId, writes);
  const active = await activeSubjects(tx, ownerId, writes);
  // A Date, not SQL now(): Prisma sends and reads timestamps in the same way.
  const updatedAt = new Date().toISOString();
  const accepted: MarkDecisionWrite[] = [];
  const rejected: MarkDecisionRejected[] = [];
  const applied: MarkDecisionWrite[] = [];
  let added = 0;

  for (const write of writes) {
    const key = subjectKey(write.subjectKind, write.subjectId);
    const current = stored.get(key);
    const subject = { subjectKind: write.subjectKind, subjectId: write.subjectId };

    if (write.decision !== null && active.has(key)) {
      rejected.push({ ...subject, reason: MarkDecisionRejection.ActiveEntry });
      continue;
    }

    if (current && current.decision === write.decision) {
      accepted.push(storedWrite(current));
      continue;
    }

    // A clear of a key without a row has nothing to clear.
    if (!current && write.decision === null) {
      accepted.push({ ...subject, decision: null, updatedAt });
      continue;
    }

    added += (write.decision === null ? 0 : 1) - (current?.decision ? 1 : 0);
    applied.push({ ...subject, decision: write.decision, updatedAt });
    accepted.push({ ...subject, decision: write.decision, updatedAt });
  }

  if (added > 0 && (await decisionCount(tx, ownerId)) + added > MARK_DECISION_MAX_PER_OWNER)
    throw new ApiException(
      409,
      ApiErrorCode.MarkDecisionLimit,
      'The owner has too many private decisions',
    );

  // Replace the applied keys in two statements. The owner lock keeps other writers out.
  if (applied.length) {
    await tx.markDecision.deleteMany({ where: keyFilter(ownerId, applied) });
    await tx.markDecision.createMany({
      data: applied.map((write) => ({
        ownerId,
        subjectKind: write.subjectKind,
        subjectId: write.subjectId,
        decision: write.decision,
        updatedAt: new Date(write.updatedAt),
      })),
    });
  }

  return { schemaVersion: 1, accepted, rejected };
}

/** Lists the current decisions of an owner, newest first. Tombstones are not in the list. */
export async function listMarkDecisions(
  database: PrismaClient,
  ownerId: string,
): Promise<MarkDecision[]> {
  const rows = await database.markDecision.findMany({
    where: { ownerId, decision: { not: null } },
    orderBy: [{ updatedAt: 'desc' }, { subjectKind: 'asc' }, { subjectId: 'asc' }],
    select: { subjectKind: true, subjectId: true, decision: true, updatedAt: true },
  });

  return rows.map((row) => storedWrite(row) as MarkDecision);
}
