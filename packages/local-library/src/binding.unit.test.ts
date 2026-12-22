import { createRxDatabase, type RxCollection, type RxJsonSchema } from 'rxdb/plugins/core';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { describe, expect, it } from 'vitest';
import bindingV1Schema from './binding-v1.schema.json';
import { createLocalDatabase, readCollection } from './database';
import type { SyncBinding } from './models/sync-models';
import { linkDevice } from './sync-session';

const ownerId = '6f1b9c2e-3a4d-4e5f-8a9b-0c1d2e3f4a5b';

const otherOwnerId = '7a2c8d3f-4b5e-4f6a-9b0c-1d2e3f4a5b6c';

/** Stores a binding as a public build with binding schema 1 wrote it. */
async function writeBindingV1(name: string): Promise<void> {
  const database = await createRxDatabase<{
    binding: RxCollection<Omit<SyncBinding, 'email'>>;
  }>({ name, storage: getRxStorageMemory() });
  const { binding } = await database.addCollections({
    binding: { schema: bindingV1Schema as RxJsonSchema<Omit<SyncBinding, 'email'>> },
  });
  await binding.insert({
    key: 'device',
    ownerId,
    generation: 3,
    phase: 'linked',
    initialCheckpoint: { cursor: '12', entryId: null },
    seedRevision: 7,
  });
  await database.close();
}

describe('device account binding', () => {
  it('keeps the binding of schema 1 and adds an unknown email', async () => {
    await writeBindingV1('binding-migration');
    const database = await createLocalDatabase('binding-migration', getRxStorageMemory());

    expect(await readCollection(database.binding)).toEqual([
      {
        key: 'device',
        ownerId,
        email: null,
        generation: 3,
        phase: 'linked',
        initialCheckpoint: { cursor: '12', entryId: null },
        seedRevision: 7,
      },
    ]);
    await database.close();
  });

  it('updates the email only when the bound account signs in again', async () => {
    const database = await createLocalDatabase('binding-email', getRxStorageMemory());
    await linkDevice(database, { ownerId, email: 'first@example.com' });
    await linkDevice(database, { ownerId, email: 'second@example.com' });
    await linkDevice(database, { ownerId, email: null });
    await linkDevice(database, { ownerId: otherOwnerId, email: 'other@example.com' });

    expect(await readCollection(database.binding)).toMatchObject([
      { ownerId, email: 'second@example.com' },
    ]);
    await database.close();
  });
});
