import type { LocalDatabase, WebsiteLocalDatabase } from './database';
import { markDecisionSyncLock, markDecisionWriteLock } from './mark-decision-repository';

/**
 * Deletes the quick marking decisions and sessions of a database, also the pending writes. A
 * database that the extension opened has no such collections, so nothing changes. The website
 * sign-out deletes the whole database; the account deletion of a bound library calls this. Stop
 * the decision sync first, so no later run reads the server decisions again.
 */
export async function clearMarkingData(
  database: LocalDatabase | WebsiteLocalDatabase,
): Promise<void> {
  const { markDecisions, markSessions } = database.collections as Partial<
    WebsiteLocalDatabase['collections']
  >;

  if (!markDecisions || !markSessions) return;

  // A running sync ends first, so its late server answers cannot bring decisions back.
  await navigator.locks.request(markDecisionSyncLock(database), () =>
    navigator.locks.request(markDecisionWriteLock(database), async () => {
      await markDecisions.find().remove();
      await markSessions.find().remove();
    }),
  );
}
