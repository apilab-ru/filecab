import { createRxDatabase, type RxCollection, type RxJsonSchema } from 'rxdb/plugins/core';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { Category, emptySnapshot } from '@filecab/contracts';
import oldEntrySchema from '../src/library/entry-v0.schema.json';

/**
 * Stores an entry of schema 0. Its genres have label arrays, its titles and descriptions are
 * lists and its references have namespaces, which the current types reject.
 */
interface LegacyEntry {
  entryId: string;
  [field: string]: unknown;
}

const provenance = { source: 'filecab', retrievedAt: '2026-11-11T00:00:00.000Z', verified: true };

/** Creates an entry written by an extension build of entry schema 0. */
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
        userTitle: 'Legacy genres',
        status: null,
        rating: 0,
        progress: 0,
        comment: '',
        sources: [],
        snapshot: {
          ...emptySnapshot(),
          originalTitle: { text: 'Shingeki no Kyojin', language: 'ja-Latn', provenance },
          titles: [
            { text: 'Атака титанов', language: 'ru', provenance },
            { text: 'Attack on Titan', language: 'en', provenance },
            { text: 'AoT', language: 'short', provenance },
          ],
          descriptions: [{ text: 'Описание', language: 'und', provenance }],
          references: [
            { namespace: 'smotret', entity: 'series', id: '7', granularity: 'series', provenance },
            { namespace: 'anidb', entity: 'anime', id: '7103', granularity: 'series', provenance },
            { namespace: 'tmdb', entity: 'tv', id: '42', granularity: 'series', provenance },
          ],
          genres: [
            {
              genreId: 'genre-adventure',
              key: 'adventure',
              labels: [
                { text: 'Приключения', language: 'ru', provenance },
                { text: 'Adventure', language: 'und', provenance },
              ],
            },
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
