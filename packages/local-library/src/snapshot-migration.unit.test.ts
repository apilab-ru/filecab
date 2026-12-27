import { createRxDatabase, type RxCollection, type RxJsonSchema } from 'rxdb/plugins/core';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { describe, expect, it } from 'vitest';
import { Category, emptySnapshot, type Snapshot } from '@filecab/contracts';
import { createLocalDatabase, readCollection, type LocalEntry } from './database';
import oldEntrySchema from './entry-v4.schema.json';
import entrySchemaV5 from './entry-v5.schema.json';

const now = '2026-12-01T00:00:00.000Z';

/** Builds a stored entry of schema 4, without the fields of schema 5. */
function entryOfSchema4(entryId: string, posterUrl: string): LocalEntry {
  const { posterUrlRu, descriptionSources, ...snapshot } = emptySnapshot();

  return {
    entryId,
    entry: {
      schemaVersion: 1,
      entryId,
      catalogId: null,
      category: Category.Films,
      userTitle: 'Stored film',
      status: null,
      rating: 0,
      progress: 0,
      comment: 'note',
      sources: [],
      snapshot: { ...snapshot, posterUrl, year: 2020 } as Snapshot,
      createdAt: now,
      updatedAt: now,
      serverVersion: null,
      deleted: false,
    },
    localRevision: 1,
    localUpdatedAt: Date.parse(now),
    undoBefore: null,
    undoUntil: null,
  };
}

describe('entry schema 4 to 5', () => {
  it('keeps the data and copies only a poster that works in Russia', async () => {
    const kinopoisk = entryOfSchema4(
      '6f1b9c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b',
      'https://st.svc.cdn.yandex.net/poster.jpg',
    );
    const tmdb = entryOfSchema4(
      '7a2c8d3f-4b5e-4f6a-9b0c-1d2e3f4a5b6c',
      'https://image.tmdb.org/t/p/w342/abc.jpg',
    );
    const old = await createRxDatabase<{ entries: RxCollection<LocalEntry> }>({
      name: 'poster-migration',
      storage: getRxStorageMemory(),
    });
    const { entries } = await old.addCollections({
      entries: { schema: oldEntrySchema as RxJsonSchema<LocalEntry> },
    });
    await entries.bulkInsert([kinopoisk, tmdb]);
    await old.close();

    const database = await createLocalDatabase('poster-migration', getRxStorageMemory());
    const stored = await readCollection(database.entries);

    for (const [before, posterUrlRu] of [
      [kinopoisk, kinopoisk.entry.snapshot.posterUrl],
      [tmdb, null],
    ] as const)
      expect(stored).toContainEqual({
        ...before,
        entry: {
          ...before.entry,
          snapshot: { ...before.entry.snapshot, posterUrlRu, descriptionSources: null },
        },
      });

    await database.close();
  });
});

describe('entry schema 5 to 6', () => {
  it('keeps each stored progress, and then stores unknown progress, null, as null', async () => {
    const earlier = entryOfSchema4('8b3d9e4a-5c6f-4a7b-8c1d-2e3f4a5b6c7d', 'https://x/p.jpg');
    const stored: LocalEntry = {
      ...earlier,
      entry: {
        ...earlier.entry,
        snapshot: { ...earlier.entry.snapshot, posterUrlRu: null, descriptionSources: null },
      },
    };
    const old = await createRxDatabase<{ entries: RxCollection<LocalEntry> }>({
      name: 'progress-migration',
      storage: getRxStorageMemory(),
    });
    const { entries } = await old.addCollections({
      entries: { schema: entrySchemaV5 as RxJsonSchema<LocalEntry> },
    });
    await entries.insert(stored);
    await old.close();

    const database = await createLocalDatabase('progress-migration', getRxStorageMemory());
    const unknownId = '9c4e0f5b-6d7a-4b8c-9d2e-3f4a5b6c7d8e';
    const unknown: LocalEntry = {
      ...stored,
      entryId: unknownId,
      entry: { ...stored.entry, entryId: unknownId, progress: null },
    };
    await database.entries.insert(unknown);

    expect(await readCollection(database.entries)).toEqual(
      expect.arrayContaining([stored, unknown]),
    );

    await database.close();
  });
});
