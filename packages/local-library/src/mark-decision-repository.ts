import { MarkSubjectKind, type MarkDecisionKey } from '@filecab/contracts';
import type { RxCollection } from 'rxdb/plugins/core';
import { readCollection, type WebsiteLocalDatabase } from './database';
import type {
  LocalAcknowledgedMarkDecision,
  LocalMarkDecision,
  LocalSentMarkDecision,
} from './models/local-mark-decision';
import type { MarkDecisionChange } from './models/mark-decision-change';
import type { MarkDecisionState } from './models/mark-decision-state';
import { LocalLibraryError } from './repository';

/** Builds the local key of a decision: `title:<catalogId>` or `franchise:<franchise key>`. */
export function markDecisionKey(subject: MarkDecisionKey): string {
  // The server stores lowercase catalog IDs, so the local key uses them too.
  const subjectId =
    subject.subjectKind === MarkSubjectKind.Title
      ? subject.subjectId.toLowerCase()
      : subject.subjectId;

  return `${subject.subjectKind}:${subjectId}`;
}

/** Names the lock that serializes local decision writes with the sync updates of one database. */
export function markDecisionWriteLock(database: { name: string }): string {
  return `${database.name}:mark-decisions`;
}

/**
 * Names the lock that lets one tab at a time send the pending decisions of a database. A clear
 * takes it too, so a running sync never writes server decisions back after the clear.
 */
export function markDecisionSyncLock(database: { name: string }): string {
  return `${database.name}:mark-decision-sync`;
}

/** Reads the stored decisions of the given keys directly from storage, without the query cache. */
export async function storedMarkDecisions(
  collection: RxCollection<LocalMarkDecision>,
  keys: string[],
): Promise<Map<string, LocalMarkDecision>> {
  const records = await collection.storageInstance.findDocumentsById(keys, false);

  return new Map(
    records.map((record) => {
      const decision = Object.fromEntries(
        Object.entries(record).filter(([field]) => !field.startsWith('_')),
      ) as unknown as LocalMarkDecision;

      return [decision.key, decision];
    }),
  );
}

/** Writes decision rows, or fails when storage refuses one. */
export async function upsertMarkDecisions(
  collection: RxCollection<LocalMarkDecision>,
  rows: LocalMarkDecision[],
): Promise<void> {
  if (!rows.length) return;

  const { error } = await collection.bulkUpsert(rows);

  if (error.length) throw new LocalLibraryError('STORAGE_UNAVAILABLE');
}

/** Removes decision rows, or fails when storage refuses one. */
export async function removeMarkDecisions(
  collection: RxCollection<LocalMarkDecision>,
  keys: string[],
): Promise<void> {
  if (!keys.length) return;

  const { error } = await collection.bulkRemove(keys);

  if (error.length) throw new LocalLibraryError('STORAGE_UNAVAILABLE');
}

/** Returns an ISO time after the previous time of the key, so each write of a key is distinct. */
function nextModificationTime(previous: LocalMarkDecision | undefined): string {
  const after = previous ? Date.parse(previous.updatedAt) + 1 : 0;

  return new Date(Math.max(Date.now(), after)).toISOString();
}

/** Returns the value of a settled row as an acknowledged value. */
function settledValue(row: LocalMarkDecision | undefined): LocalAcknowledgedMarkDecision | null {
  if (!row?.decision) return null;

  return { decision: row.decision, updatedAt: row.updatedAt };
}

/**
 * Returns the sent pending write that a new write of the key replaces: the previous row when a
 * request carried it, or the write that the previous unsent row replaced.
 */
function replacedSentOf(previous: LocalMarkDecision | undefined): LocalSentMarkDecision | null {
  if (!previous?.pending) return null;

  if (previous.sent) return { decision: previous.decision, updatedAt: previous.updatedAt };

  return previous.replacedSent;
}

/**
 * Replaces pending rows with their last acknowledged values, and removes the rows without one. The
 * caller holds the decision write lock.
 */
export async function restoreAcknowledged(
  collection: RxCollection<LocalMarkDecision>,
  rows: LocalMarkDecision[],
): Promise<void> {
  const settled = rows.flatMap((row) =>
    row.acknowledged
      ? [
          {
            ...row,
            ...row.acknowledged,
            pending: false,
            sent: true,
            acknowledged: null,
            replacedSent: null,
          },
        ]
      : [],
  );
  await upsertMarkDecisions(collection, settled);
  await removeMarkDecisions(
    collection,
    rows.filter((row) => !row.acknowledged).map((row) => row.key),
  );
}

/** Orders decisions newest first. */
function newestFirst(a: LocalMarkDecision, b: LocalMarkDecision): number {
  return b.updatedAt.localeCompare(a.updatedAt);
}

/**
 * Keeps the private quick marking decisions of the signed-in owner on the website. A local write
 * stays pending until the server acknowledges it, and keeps the last acknowledged value for a
 * discard. A pending clear keeps its row with a null decision. A guest library has no binding, so
 * it cannot store decisions. See specs/quick-marking.md#private-outcomes-and-local-state.
 */
export class LocalMarkDecisionRepository {
  constructor(private readonly database: WebsiteLocalDatabase) {}

  /**
   * Reads the current decision of a key and tells whether it left the device. A key without a row
   * has no decision and nothing to send.
   */
  async read(key: string): Promise<MarkDecisionState> {
    const row = (await storedMarkDecisions(this.database.markDecisions, [key])).get(key);

    return { decision: row?.decision ?? null, sent: !row?.pending || row.sent };
  }

  /** Reads all decisions, newest first. */
  async list(): Promise<LocalMarkDecision[]> {
    return (await readCollection(this.database.markDecisions)).sort(newestFirst);
  }

  /**
   * Calls `next` with all decisions, newest first: one time at the start and after each change,
   * also from another tab. Returns a function that stops the calls.
   */
  observe(next: (decisions: LocalMarkDecision[]) => void, error: () => void): () => void {
    let stopped = false;
    const read = () => {
      void this.list()
        .then((decisions) => {
          if (!stopped) next(decisions);
        })
        .catch(() => {
          if (!stopped) error();
        });
    };
    const subscription = this.database.markDecisions.find().$.subscribe({ next: read, error });

    return () => {
      stopped = true;
      subscription.unsubscribe();
    };
  }

  /**
   * Writes or clears decisions locally in one write. Each changed row is pending until the server
   * acknowledges it. A change to the current value of a key changes nothing. Fails with
   * `NOT_FOUND` in a guest library.
   */
  async write(changes: MarkDecisionChange[]): Promise<LocalMarkDecision[]> {
    return navigator.locks.request(markDecisionWriteLock(this.database), async () => {
      const [binding] = await readCollection(this.database.binding);

      if (!binding) throw new LocalLibraryError('NOT_FOUND');

      const keyed = new Map(changes.map((change) => [markDecisionKey(change), change]));
      const stored = await storedMarkDecisions(this.database.markDecisions, [...keyed.keys()]);
      const rows: LocalMarkDecision[] = [];

      for (const [key, change] of keyed) {
        const previous = stored.get(key);

        if (previous?.decision === change.decision) continue;

        rows.push({
          key,
          subjectKind: change.subjectKind,
          subjectId: key.slice(change.subjectKind.length + 1),
          decision: change.decision,
          updatedAt: nextModificationTime(previous),
          pending: true,
          sent: false,
          acknowledged: previous?.pending ? previous.acknowledged : settledValue(previous),
          replacedSent: replacedSentOf(previous),
        });
      }

      await upsertMarkDecisions(this.database.markDecisions, rows);

      return rows;
    });
  }

  /**
   * Drops a pending write that has not left the device. It brings back the sent pending write that
   * it replaced, or else the last value that the server acknowledged. Without such a value the row
   * goes. Returns false and changes nothing when
   * the key has no pending write, or when a request carried it: then only a compensating write
   * undoes it.
   */
  async discard(key: string): Promise<boolean> {
    return navigator.locks.request(markDecisionWriteLock(this.database), async () => {
      const row = (await storedMarkDecisions(this.database.markDecisions, [key])).get(key);

      if (!row?.pending || row.sent) return false;

      if (row.replacedSent)
        await upsertMarkDecisions(this.database.markDecisions, [
          { ...row, ...row.replacedSent, sent: true, replacedSent: null },
        ]);
      else await restoreAcknowledged(this.database.markDecisions, [row]);

      return true;
    });
  }
}
