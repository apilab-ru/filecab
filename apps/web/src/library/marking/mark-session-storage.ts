import type { WebsiteLocalDatabase } from '@filecab/local-library';
import type { MarkSessionPorts, MarkSessionRecord } from '@filecab/library/quick-marking';

/** Keeps the unfinished sessions of the device in the `markSessions` collection. */
export function createMarkSessionStorage(
  database: WebsiteLocalDatabase,
): MarkSessionPorts['storage'] {
  const sessions = database.markSessions;

  return {
    exclusive: async (filterKey, task) =>
      await navigator.locks.request(`${database.name}:mark-session:${filterKey}`, task),
    async load(filterKey) {
      // The storage read does not wait for the change events of another tab.
      const [record] = await sessions.storageInstance.findDocumentsById([filterKey], false);

      if (!record) return null;

      return Object.fromEntries(
        Object.entries(record).filter(([field]) => !field.startsWith('_')),
      ) as unknown as MarkSessionRecord;
    },
    async save(record) {
      await sessions.incrementalUpsert(record);
    },
    async remove(filterKey) {
      await sessions.bulkRemove([filterKey]);
    },
  };
}
