import {
  compactEntry,
  withSnapshot,
  type CompactServerEntry,
  type ServerEntry,
  type Snapshot,
} from '@filecab/contracts';
import type { Prisma, PrismaClient } from '../generated/prisma/client';

/** A database client or transaction that can read catalog items. */
type CatalogReader = Pick<PrismaClient, 'catalogItem'>;

/** Converts a validated domain document to Prisma JSON storage. */
function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/**
 * Builds the stored document of an entry. An entry with a catalog link stores no snapshot. See
 * specs/library-api.md#transactional-persistence.
 */
export function storedDocument(entry: ServerEntry): Prisma.InputJsonValue {
  return json(compactEntry(entry));
}

/** Adds the catalog snapshot to stored documents, with one catalog read for all of them. */
export async function readEntries(
  database: CatalogReader,
  documents: unknown[],
): Promise<ServerEntry[]> {
  const stored = documents as CompactServerEntry[];
  const catalogIds = [
    ...new Set(
      stored.flatMap((entry) => (entry.catalogId && !entry.snapshot ? [entry.catalogId] : [])),
    ),
  ];
  const catalogs = new Map(
    catalogIds.length
      ? (
          await database.catalogItem.findMany({
            where: { id: { in: catalogIds } },
            select: { id: true, snapshot: true },
          })
        ).map((catalog) => [catalog.id, catalog.snapshot as unknown as Snapshot])
      : [],
  );

  return stored.map((entry) =>
    withSnapshot(entry, entry.catalogId ? catalogs.get(entry.catalogId) : undefined),
  );
}

/** Adds the catalog snapshot to one stored document. */
export async function readEntry(database: CatalogReader, document: unknown): Promise<ServerEntry> {
  const [entry] = await readEntries(database, [document]);

  return entry!;
}
