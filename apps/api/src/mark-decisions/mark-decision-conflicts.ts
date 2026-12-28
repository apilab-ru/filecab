import type { Prisma } from '../generated/prisma/client';

/**
 * Applies the disjoint rule of a library write: an active entry of a catalog item clears the
 * private decision of that title and of its franchise. The caller holds the owner lock of the
 * library write, so both changes commit together. A clear keeps a tombstone with the server time.
 */
export async function clearConflictingMarkDecisions(
  tx: Prisma.TransactionClient,
  ownerId: string,
  catalogId: string,
): Promise<void> {
  // Title subject IDs are lowercase. A library write can carry an uppercase catalog ID.
  const subjectId = catalogId.toLowerCase();
  // A Date parameter, not now(): Prisma sends and reads timestamps in the same way.
  const now = new Date();

  await tx.$executeRaw`
    UPDATE "MarkDecision" d
    SET "decision" = NULL,
      "updatedAt" = ${now}::timestamptz,
      "acceptedAt" = now()
    WHERE d."ownerId" = ${ownerId}::uuid
      AND d."decision" IS NOT NULL
      AND (
        (d."subjectKind" = 'title' AND d."subjectId" = ${subjectId})
        OR (d."subjectKind" = 'franchise' AND d."subjectId" = (
          SELECT c."franchise" FROM "CatalogItem" c WHERE c."id" = ${subjectId}::uuid
        ))
      )`;
}
