import {
  ApiErrorCode,
  MARK_DECISION_MAX_WRITE,
  SyncErrorCode,
  type MarkDecision,
  MarkDecisionRejection,
  type MarkDecisionRejected,
  type MarkDecisionWrite,
  type MarkDecisionWriteResponse,
} from '@filecab/contracts';
import { readCollection, type WebsiteLocalDatabase } from './database';
import {
  markDecisionKey,
  markDecisionSyncLock,
  markDecisionWriteLock,
  removeMarkDecisions,
  restoreAcknowledged,
  storedMarkDecisions,
  upsertMarkDecisions,
} from './mark-decision-repository';
import type { LocalMarkDecision } from './models/local-mark-decision';
import {
  MarkDecisionSyncPhase,
  type MarkDecisionSyncStatus,
} from './models/mark-decision-sync-status';
import type { MarkDecisionSyncOptions } from './models/mark-decision-sync-options';
import type { MarkDecisionTransport } from './models/mark-decision-transport';
import type { SyncBinding } from './models/sync-models';
import type { SyncStatus } from './models/sync-status';
import { SyncError } from './sync-error';

/** The wait after a local decision change before the sync sends it. */
export const MARK_DECISION_SYNC_DEBOUNCE_MS = 1000;

/** The wait after a failed decision sync before the next run. */
export const MARK_DECISION_SYNC_RETRY_MS = 30000;

/** Failures that a timed retry cannot fix. A local change, a reconnect or a reopen still retries. */
const MARK_DECISION_FINAL_ERRORS = new Set<string>([
  SyncErrorCode.AccountChanged,
  ApiErrorCode.MarkDecisionLimit,
]);

/** Controls a running private decision sync. */
export interface MarkDecisionSync {
  /** Runs the sync now, or after the current run. Resolves when the run ends; never rejects. */
  sync(): Promise<void>;
  /**
   * Takes the status of the library replication. While it is not idle, a decision that the server
   * rejects for an active entry stays pending, because a local entry deletion may still wait for
   * its push. When the library becomes idle, the sync sends such decisions again. Without a call,
   * the library counts as idle.
   */
  libraryStatus(phase: SyncStatus['phase']): void;
  /** Stops the sync. A request in flight does not change local data after the stop. */
  stop(): void;
}

/** The result of one private decision sync. */
export interface MarkDecisionSyncResult {
  /** The writes that the server rejected. Their rows have the server value again. */
  rejected: MarkDecisionRejected[];
  /** The number of active entry rejections that stay pending for the next library push. */
  held: number;
}

/** Controls one private decision sync. */
export interface MarkDecisionSyncControl {
  /** Tells that the sync stopped. Then no request starts and no local row changes. */
  stopped?: () => boolean;
  /** Tells that a library push may be pending, so an active entry rejection stays pending. */
  holdActiveEntry?: () => boolean;
}

/** Fails unless the device library is still linked to the binding of the sync. */
async function assertBound(database: WebsiteLocalDatabase, binding: SyncBinding): Promise<void> {
  const [current] = await readCollection(database.binding);

  if (
    !current ||
    current.ownerId !== binding.ownerId ||
    current.generation !== binding.generation ||
    current.phase !== 'linked'
  )
    throw new SyncError(SyncErrorCode.AccountChanged);
}

/** Converts a pending local row to a write of the contract. A retry sends the same time. */
function pendingWrite(row: LocalMarkDecision): MarkDecisionWrite {
  return {
    subjectKind: row.subjectKind,
    subjectId: row.subjectId,
    decision: row.decision,
    updatedAt: row.updatedAt,
  };
}

/** Tells whether a stored row is still the pending write that the sync sent. */
function isSentWrite(row: LocalMarkDecision | undefined, sent: LocalMarkDecision): boolean {
  return (
    row?.pending === true && row.updatedAt === sent.updatedAt && row.decision === sent.decision
  );
}

/** Orders the pending writes: clears first, so a batch can free room under the owner limit. */
function sendOrder(a: LocalMarkDecision, b: LocalMarkDecision): number {
  const clears = Number(b.decision === null) - Number(a.decision === null);

  return clears || a.updatedAt.localeCompare(b.updatedAt);
}

/** Converts a server value to the acknowledged value of a pending row. */
function acknowledgedOf(value: MarkDecisionWrite | undefined): LocalMarkDecision['acknowledged'] {
  return value?.decision ? { decision: value.decision, updatedAt: value.updatedAt } : null;
}

/** Tells whether two acknowledged values are the same. */
function sameAcknowledged(
  a: LocalMarkDecision['acknowledged'],
  b: LocalMarkDecision['acknowledged'],
): boolean {
  return a?.decision === b?.decision && a?.updatedAt === b?.updatedAt;
}

/** Tells whether the sent pending write that a newer row replaced is the given write. */
function replacedBy(row: LocalMarkDecision, write: LocalMarkDecision): boolean {
  return (
    row.replacedSent?.updatedAt === write.updatedAt && row.replacedSent.decision === write.decision
  );
}

/**
 * Applies the result of one write batch and returns the final rejections and the held ones. An
 * accepted write takes the server value and time, and an accepted clear removes the row. A
 * rejected write brings back the last acknowledged value, except an active entry rejection that
 * `hold` keeps pending. A row that changed after the send stays pending. It keeps an accepted
 * value as its acknowledged value, and forgets the answered write that it replaced.
 */
async function acknowledge(
  database: WebsiteLocalDatabase,
  sent: LocalMarkDecision[],
  response: MarkDecisionWriteResponse,
  hold: boolean,
): Promise<MarkDecisionSyncResult> {
  const sentByKey = new Map(sent.map((row) => [row.key, row]));
  const stored = await storedMarkDecisions(database.markDecisions, [...sentByKey.keys()]);
  const upserts: LocalMarkDecision[] = [];
  const removals: string[] = [];
  const restored: LocalMarkDecision[] = [];
  const result: MarkDecisionSyncResult = { rejected: [], held: 0 };

  for (const accepted of response.accepted) {
    const key = markDecisionKey(accepted);
    const write = sentByKey.get(key);
    const row = stored.get(key);

    if (!write || !row) continue;

    if (!isSentWrite(row, write)) {
      if (row.pending)
        upserts.push({
          ...row,
          acknowledged: acknowledgedOf(accepted),
          replacedSent: replacedBy(row, write) ? null : row.replacedSent,
        });

      continue;
    }

    if (accepted.decision === null) removals.push(key);
    else
      upserts.push({
        ...write,
        decision: accepted.decision,
        updatedAt: accepted.updatedAt,
        pending: false,
        sent: true,
        acknowledged: null,
        replacedSent: null,
      });
  }

  for (const rejected of response.rejected) {
    const key = markDecisionKey(rejected);
    const write = sentByKey.get(key);
    const row = stored.get(key);

    if (!write || !row) continue;

    if (!isSentWrite(row, write)) {
      if (row.pending && replacedBy(row, write)) upserts.push({ ...row, replacedSent: null });

      continue;
    }

    if (hold && rejected.reason === MarkDecisionRejection.ActiveEntry) {
      result.held += 1;
      continue;
    }

    restored.push(row);
    result.rejected.push(rejected);
  }

  await upsertMarkDecisions(database.markDecisions, upserts);
  await removeMarkDecisions(database.markDecisions, removals);
  await restoreAcknowledged(database.markDecisions, restored);

  return result;
}

/**
 * Replaces the settled local rows with the current server decisions. Pending rows stay, so a local
 * write that the server has not acknowledged is never lost. They take the server value as their
 * acknowledged value.
 */
async function replaceAcknowledged(
  database: WebsiteLocalDatabase,
  decisions: MarkDecision[],
): Promise<void> {
  const local = new Map(
    (await readCollection(database.markDecisions)).map((row) => [row.key, row]),
  );
  const server = new Map(decisions.map((decision) => [markDecisionKey(decision), decision]));
  const upserts: LocalMarkDecision[] = [];
  const removals: string[] = [];

  for (const row of local.values()) {
    const acknowledged = acknowledgedOf(server.get(row.key));

    if (row.pending && !sameAcknowledged(row.acknowledged, acknowledged))
      upserts.push({ ...row, acknowledged });
  }

  for (const [key, decision] of server) {
    const row = local.get(key);

    if (row?.pending) continue;

    if (row?.decision === decision.decision && row.updatedAt === decision.updatedAt) continue;

    upserts.push({
      key,
      subjectKind: decision.subjectKind,
      subjectId: key.slice(decision.subjectKind.length + 1),
      decision: decision.decision,
      updatedAt: decision.updatedAt,
      pending: false,
      sent: true,
      acknowledged: null,
      replacedSent: null,
    });
  }

  for (const row of local.values())
    if (!row.pending && !server.has(row.key)) removals.push(row.key);

  await upsertMarkDecisions(database.markDecisions, upserts);
  await removeMarkDecisions(database.markDecisions, removals);
}

/**
 * Marks the still pending rows of a batch as sent, so a discard no longer drops them, and returns
 * them as they are sent. The caller holds the decision write lock.
 */
async function markSent(
  database: WebsiteLocalDatabase,
  batch: LocalMarkDecision[],
): Promise<LocalMarkDecision[]> {
  const stored = await storedMarkDecisions(
    database.markDecisions,
    batch.map((row) => row.key),
  );
  const pending = batch.flatMap((row) => {
    const current = stored.get(row.key);

    return current?.pending ? [{ ...current, sent: true }] : [];
  });
  await upsertMarkDecisions(
    database.markDecisions,
    pending.filter((row) => !stored.get(row.key)!.sent),
  );

  return pending;
}

/**
 * Runs one private decision sync of the bound owner: sends the pending writes in batches of at
 * most 500, then reads the server list and replaces the settled rows. A batch is marked as sent
 * before its request, so a discard no longer drops it. One tab at a time runs it, so a second run
 * never sends the same pending write again. Throws when a request or a local write fails, or the
 * binding changes; the pending writes stay.
 */
export async function syncMarkDecisions(
  database: WebsiteLocalDatabase,
  binding: SyncBinding,
  transport: MarkDecisionTransport,
  control: MarkDecisionSyncControl = {},
): Promise<MarkDecisionSyncResult> {
  const stopped = control.stopped ?? (() => false);
  const result: MarkDecisionSyncResult = { rejected: [], held: 0 };

  return navigator.locks.request(markDecisionSyncLock(database), async () => {
    if (stopped()) return result;

    await assertBound(database, binding);
    const pending = (await readCollection(database.markDecisions))
      .filter((row) => row.pending)
      .sort(sendOrder);

    for (let start = 0; start < pending.length; start += MARK_DECISION_MAX_WRITE) {
      const batch = await navigator.locks.request(markDecisionWriteLock(database), async () => {
        if (stopped()) return null;

        await assertBound(database, binding);

        return markSent(database, pending.slice(start, start + MARK_DECISION_MAX_WRITE));
      });

      if (!batch || stopped()) return result;

      if (!batch.length) continue;

      const response = await transport.write(binding.ownerId, {
        decisions: batch.map(pendingWrite),
      });

      if (stopped()) return result;

      const batchResult = await navigator.locks.request(
        markDecisionWriteLock(database),
        async () => {
          await assertBound(database, binding);

          return acknowledge(database, batch, response, control.holdActiveEntry?.() ?? false);
        },
      );
      result.rejected.push(...batchResult.rejected);
      result.held += batchResult.held;
    }

    if (stopped()) return result;

    const list = await transport.list(binding.ownerId);

    if (stopped()) return result;

    await navigator.locks.request(markDecisionWriteLock(database), async () => {
      await assertBound(database, binding);
      await replaceAcknowledged(database, list.decisions);
    });

    return result;
  });
}

/** Reads the error code of a failed run. */
function failureCode(error: unknown): ApiErrorCode | SyncErrorCode {
  return error instanceof SyncError ? error.code : SyncErrorCode.RequestFailed;
}

/**
 * Runs the private decision sync of a linked binding until the returned stop function is called:
 * at the start, after each local change (debounced), on reconnect and after a failure. Start it on
 * the website only, for a signed-in owner. A guest library has no binding and no decision sync.
 */
export function startMarkDecisionSync(
  database: WebsiteLocalDatabase,
  binding: SyncBinding,
  transport: MarkDecisionTransport,
  options: MarkDecisionSyncOptions = {},
): MarkDecisionSync {
  const debounceMs = options.debounceMs ?? MARK_DECISION_SYNC_DEBOUNCE_MS;
  const retryMs = options.retryMs ?? MARK_DECISION_SYNC_RETRY_MS;
  let stopped = false;
  let running: Promise<void> | null = null;
  let again = false;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let libraryIdle = true;
  // Counts the library changes that are not idle, so a push that starts during a run also holds.
  let libraryChanges = 0;
  let held = 0;
  const report = (status: MarkDecisionSyncStatus) => {
    if (!stopped) options.onStatus?.(status);
  };
  const runOnce = async (): Promise<boolean> => {
    report({ phase: MarkDecisionSyncPhase.Syncing });
    const changesAtStart = libraryChanges;
    try {
      const result = await syncMarkDecisions(database, binding, transport, {
        stopped: () => stopped,
        holdActiveEntry: () => !libraryIdle || libraryChanges !== changesAtStart,
      });
      held = result.held;

      if (result.rejected.length && !stopped) options.onRejected?.(result.rejected);

      report({ phase: MarkDecisionSyncPhase.Idle });

      return true;
    } catch (error) {
      const code = failureCode(error);
      report({ phase: MarkDecisionSyncPhase.Failed, error: code });

      if (!stopped && !MARK_DECISION_FINAL_ERRORS.has(code)) {
        clearTimeout(retry);
        retry = setTimeout(() => void sync(), retryMs);
      }

      return false;
    }
  };
  const sync = (): Promise<void> => {
    if (stopped) return Promise.resolve();

    if (running) {
      again = true;

      return running;
    }

    clearTimeout(retry);
    running = (async () => {
      do {
        again = false;
        // A run can hold a rejection after the library became idle during it; run again then.
      } while ((await runOnce()) && (again || (held > 0 && libraryIdle)) && !stopped);
    })().finally(() => {
      running = null;
    });

    return running;
  };
  const schedule = () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => void sync(), debounceMs);
  };
  const online = () => void sync();
  // Only a local write makes a pending row that no request carried yet.
  const changes = database.markDecisions.$.subscribe((event) => {
    const row = event.documentData;

    if (event.operation !== 'DELETE' && row?.pending && !row.sent) schedule();
  });

  if (typeof window !== 'undefined') window.addEventListener('online', online);

  void sync();

  return {
    sync,
    libraryStatus: (phase) => {
      const pushed = phase === 'idle' && !libraryIdle;
      libraryIdle = phase === 'idle';

      if (!libraryIdle) libraryChanges += 1;

      if (pushed && held) void sync();
    },
    stop: () => {
      stopped = true;
      clearTimeout(debounce);
      clearTimeout(retry);
      changes.unsubscribe();

      if (typeof window !== 'undefined') window.removeEventListener('online', online);
    },
  };
}
