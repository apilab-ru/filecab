import { applyEntryPatch, type ServerEntry } from '@filecab/contracts';
import { PendingChangeKind, type PendingChange } from './models/pending-change';

/**
 * Shows the pending changes over the acknowledged entries, in the order of the requests. A
 * create or a restore never replaces an entry that the cache already holds.
 */
export function applyPendingChanges(
  entries: ServerEntry[],
  changes: PendingChange[],
): ServerEntry[] {
  if (!changes.length) return entries;

  const byId = new Map(entries.map((entry) => [entry.entryId, entry]));

  for (const change of changes) {
    const current = byId.get(change.entryId);

    if (change.kind === PendingChangeKind.Delete) {
      byId.delete(change.entryId);
      continue;
    }

    if (change.kind === PendingChangeKind.Update) {
      if (current)
        byId.set(change.entryId, {
          ...applyEntryPatch(current, change.patch, change.at, current.serverVersion),
          serverVersion: current.serverVersion,
        });

      continue;
    }

    if (!current) byId.set(change.entryId, { ...change.entry, deleted: false });
  }

  return [...byId.values()];
}
