import type { LocalEntry, LocalLibraryRepository } from '@filecab/local-library';
import type { MarkLibraryEntry, MarkSessionPorts } from '@filecab/library/quick-marking';
import type { MarkCatalog } from './mark-catalog';

/** Returns the fields that the session engine compares. */
function markEntry({ entry }: LocalEntry): MarkLibraryEntry {
  return {
    entryId: entry.entryId,
    status: entry.status,
    progress: entry.progress,
    rating: entry.rating,
    annotated: entry.userTitle !== '' || entry.comment !== '' || entry.sources.length > 0,
    // The pull gives an accepted create its server version.
    sent: entry.serverVersion !== null,
  };
}

/**
 * Writes the marks through the ordinary entries collection and its replication. `rows` reads the
 * committed entries.
 */
export function createMarkLibrary(
  repository: Pick<LocalLibraryRepository, 'create' | 'update' | 'delete'>,
  rows: () => Promise<LocalEntry[]>,
  catalog: MarkCatalog,
): MarkSessionPorts['library'] {
  /** Returns the active row of an entry, or fails. */
  const activeRow = async (entryId: string) => {
    const row = (await rows()).find((item) => item.entryId === entryId && !item.entry.deleted);

    if (!row) throw new Error('The entry is gone');

    return row;
  };

  return {
    async read(catalogId) {
      const row = (await rows()).find(
        ({ entry }) => !entry.deleted && entry.catalogId === catalogId,
      );

      return row ? markEntry(row) : null;
    },
    // One scan of the entries serves a whole refresh.
    async readMany(catalogIds) {
      const wanted = new Set(catalogIds);
      const found = new Map<string, MarkLibraryEntry>();

      for (const row of await rows()) {
        const { catalogId, deleted } = row.entry;

        if (!deleted && catalogId !== null && wanted.has(catalogId) && !found.has(catalogId))
          found.set(catalogId, markEntry(row));
      }

      return found;
    },
    async create(catalogId, category, values) {
      const record = (await catalog.load([catalogId]))[catalogId];

      // Without the snapshot, the entry would have no title or poster.
      if (!record) throw new Error('The title is not loaded');

      return markEntry(await repository.create(category, values, record));
    },
    async update(entryId, values) {
      const row = await activeRow(entryId);

      return markEntry(await repository.update(entryId, row.localRevision, values));
    },
    async discard(entryId) {
      const row = await activeRow(entryId);

      if (row.entry.serverVersion !== null) return false;

      // Replication sends nothing for a deleted entry without a server version.
      await repository.delete(entryId, row.localRevision);

      return true;
    },
    async delete(entryId) {
      const row = await activeRow(entryId);
      await repository.delete(entryId, row.localRevision);
    },
  };
}
