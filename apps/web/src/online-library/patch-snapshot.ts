import type { OwnerSnapshot, ServerEntry } from '@filecab/contracts';

/** Returns the newer of two decimal server versions. */
function newerVersion(current: string, next: string): string {
  return BigInt(next) > BigInt(current) ? next : current;
}

/**
 * Puts acknowledged entries into a cached owner snapshot. An older entry never replaces a newer
 * one, a tombstone removes the entry and the revision becomes the highest acknowledged version.
 */
export function patchSnapshot(snapshot: OwnerSnapshot, entries: ServerEntry[]): OwnerSnapshot {
  const byId = new Map(snapshot.entries.map((entry) => [entry.entryId, entry]));
  let revision = snapshot.revision;

  for (const next of entries) {
    const current = byId.get(next.entryId);

    if (current && BigInt(current.serverVersion) > BigInt(next.serverVersion)) continue;

    if (next.deleted) byId.delete(next.entryId);
    else byId.set(next.entryId, next);

    revision = newerVersion(revision, next.serverVersion);
  }

  return { ...snapshot, revision, entries: [...byId.values()] };
}
