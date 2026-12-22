import { createRxDatabase, type RxCollection, type RxJsonSchema } from 'rxdb/plugins/core';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import bindingSchema from '../src/binding.schema.json';
import type { SyncBinding } from '../src/models/sync-models';

/** Creates the binding of a device that is linked to an account, before the repository opens. */
export async function writeLinkedBinding(ownerId: string): Promise<void> {
  const database = await createRxDatabase<{ binding: RxCollection<SyncBinding> }>({
    name: 'filecab-local',
    storage: getRxStorageDexie(),
  });
  try {
    const { binding } = await database.addCollections({
      binding: { schema: bindingSchema as RxJsonSchema<SyncBinding> },
    });
    await binding.insert({
      key: 'device',
      ownerId,
      email: null,
      generation: 1,
      phase: 'linked',
      initialCheckpoint: null,
    });
  } finally {
    await database.close();
  }
}
