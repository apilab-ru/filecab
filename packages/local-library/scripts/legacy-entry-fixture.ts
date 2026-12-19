import { createRxDatabase, type RxCollection, type RxJsonSchema } from 'rxdb/plugins/core';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { Category, emptySnapshot } from '@filecab/contracts';
import oldEntrySchema from '../src/entry-v3.schema.json';

/**
 * Stores an entry of schema 3, the first public version. Its references have namespaces, which the
 * current types reject.
 */
interface LegacyEntry {
  entryId: string;
  [field: string]: unknown;
}

const provenance = { source: 'filecab', retrievedAt: '2026-11-11T00:00:00.000Z', verified: true };

/** Creates an entry written by an extension build of entry schema 3. */
export async function writeLegacyEntry(entryId: string): Promise<void> {
  const database = await createRxDatabase<{ entries: RxCollection<LegacyEntry> }>({
    name: 'filecab-local',
    storage: getRxStorageDexie(),
  });
  try {
    const { entries } = await database.addCollections({
      entries: { schema: oldEntrySchema as RxJsonSchema<LegacyEntry> },
    });
    const now = '2026-11-11T00:00:00.000Z';
    await entries.insert({
      entryId,
      entry: {
        schemaVersion: 1,
        entryId,
        catalogId: null,
        category: Category.Anime,
        userTitle: 'Legacy references',
        status: null,
        rating: 0,
        progress: 0,
        comment: '',
        sources: [],
        snapshot: {
          ...emptySnapshot(),
          titles: { ru: 'Атака титанов', en: 'Attack on Titan' },
          genres: ['adventure'],
          references: [
            { namespace: 'smotret', entity: 'series', id: '7', granularity: 'series', provenance },
            { namespace: 'anidb', entity: 'anime', id: '7103', granularity: 'series', provenance },
            { namespace: 'tmdb', entity: 'tv', id: '42', granularity: 'series', provenance },
          ],
        },
        createdAt: now,
        updatedAt: now,
        serverVersion: null,
        deleted: false,
      },
      localRevision: 1,
      localUpdatedAt: Date.parse(now),
      undoBefore: null,
      undoUntil: null,
    });
  } finally {
    await database.close();
  }
}
