import { recoverLocalMerges } from './merge-recovery';
import {
  SyncOperation,
  ApiErrorCode,
  SyncErrorCode,
  ConflictReason,
  compactEntry,
  withSnapshot,
  type Checkpoint,
  type Conflict,
  type Entry,
  type ReplicationPullResponse,
  type ReplicationPushResponse,
  type ServerEntry,
  type ValidationIssue,
} from '@filecab/contracts';
import { replicateRxCollection, type RxReplicationState } from 'rxdb/plugins/replication';
import {
  getLastCheckpointDoc,
  type RxReplicationWriteToMasterRow,
  type WithDeleted,
} from 'rxdb/plugins/core';
import { type LocalDatabase, type LocalEntry, readCollection } from './database';
import { differsInIntent, retainIntent } from './sync-recovery';
import { SyncError } from './sync-error';
import type { SyncRequest } from './models/sync-request';
import type { SyncBinding } from './models/sync-models';
import { syncDiagnostic } from './sync-diagnostics';
import type { SyncStatus } from './models/sync-status';
export type { SyncStatus } from './models/sync-status';

/** Wraps a master document without exposing local revision or Undo fields to the server. */
export function masterRow(entry: Entry, previous?: LocalEntry): WithDeleted<LocalEntry> {
  return {
    entryId: entry.entryId,
    entry,
    localRevision: Math.max(Date.now(), (previous?.localRevision ?? 0) + 1),
    localUpdatedAt: Date.now(),
    undoBefore: previous?.undoBefore ?? null,
    undoUntil: previous?.undoUntil ?? null,
    _deleted: false,
  };
}

/** Maps server row issues to push indexes, keeping entry field paths relative to the entry. */
function rowProblems(issues: ValidationIssue[]): Map<number, ValidationIssue> {
  const problems = new Map<number, ValidationIssue>();

  for (const issue of issues) {
    const index = issue.path[1];

    if (issue.path[0] !== 'rows' || typeof index !== 'number' || problems.has(index)) continue;

    problems.set(index, {
      path: issue.path.slice(issue.path[2] === 'proposed' ? 3 : 2),
      message: issue.message,
    });
  }

  return problems;
}

/**
 * Finds the conflicts that an earlier accepted push of this device caused. The server holds the
 * assumed state of the row with a newer version, because the client learns versions only by pull.
 * A row without an assumed state whose entry a push carried, but whose answer was lost, compares
 * the server copy with its own state as an active entry: only this device could have sent it.
 */
function ownWriteConflicts(
  rows: RxReplicationWriteToMasterRow<LocalEntry>[],
  conflicts: Conflict[],
  sent: Set<string>,
): { index: number; conflict: Conflict }[] {
  return conflicts.flatMap((conflict) => {
    const index = rows.findIndex((row) => row.newDocumentState.entryId === conflict.entryId);
    const row = rows[index];
    const proposed = row?.newDocumentState.entry;
    const unanswered =
      row &&
      !row.assumedMasterState &&
      proposed?.serverVersion === null &&
      sent.has(conflict.entryId)
        ? { ...proposed, deleted: false }
        : undefined;
    const assumed = row?.assumedMasterState?.entry ?? unanswered;
    const server = conflict.serverDocument;

    if (!assumed || !server || server.serverVersion === assumed.serverVersion) return [];

    return differsInIntent(withSnapshot(server, assumed.snapshot), assumed)
      ? []
      : [{ index, conflict }];
  });
}

/** Reads the IDs of the given entries that a push request already carried. */
async function sentEntryIds(database: LocalDatabase, entryIds: string[]): Promise<Set<string>> {
  const records = await database.sentEntries.storageInstance.findDocumentsById(entryIds, false);

  return new Set(records.map((record) => record.entryId));
}

/**
 * Marks the entries without a server version that a push request is about to carry. A failed
 * mark stops the push, so the device never loses track of an entry that the server may have.
 */
async function markSentEntries(
  database: LocalDatabase,
  rows: RxReplicationWriteToMasterRow<LocalEntry>[],
  sent: Set<string>,
): Promise<void> {
  const marks = rows
    .map((row) => row.newDocumentState.entryId)
    .filter(
      (entryId, index) =>
        !sent.has(entryId) && rows[index]!.newDocumentState.entry.serverVersion === null,
    )
    .map((entryId) => ({ entryId }));

  if (!marks.length) return;

  const { error } = await database.sentEntries.bulkUpsert(marks);

  if (error.length) throw new SyncError(SyncErrorCode.StorageUnavailable);

  marks.forEach(({ entryId }) => sent.add(entryId));
}

/**
 * Runs native RxDB replication for the explicitly bound account and metadata generation. The
 * platform supplies the request transport and the API origin of the replication identity.
 */
export function startLibraryReplication(
  database: LocalDatabase,
  binding: SyncBinding,
  status: (value: SyncStatus) => void,
  request: SyncRequest,
  apiOrigin: string,
): RxReplicationState<LocalEntry, Checkpoint> {
  let reset = false;
  const assertBound = async () => {
    const current = await database.binding.findOne('device').exec();

    if (
      reset ||
      !current ||
      current.ownerId !== binding.ownerId ||
      current.generation !== binding.generation ||
      current.phase !== 'linked'
    )
      throw new SyncError(SyncErrorCode.AccountChanged);
  };
  const call = async <T>(
    operation: SyncOperation.Pull | SyncOperation.Push,
    body: unknown,
  ): Promise<T> => {
    await assertBound();
    try {
      return await request<T>(binding.ownerId, operation, body);
    } catch (error) {
      if (error instanceof SyncError && error.code === ApiErrorCode.SyncResetRequired) {
        reset = true;
        await database.binding.findOne('device').incrementalPatch({ phase: 'reset-required' });
        status({ phase: 'reset-required', error: error.code });
      } else
        status({
          phase: 'failed',
          error: error instanceof SyncError ? error.code : SyncErrorCode.RequestFailed,
          diagnostic: syncDiagnostic(error),
        });

      throw error;
    }
  };
  /**
   * Sends the rows of own-write conflicts again, one time, with the server version. Their
   * validation issues get the row indexes of the original push.
   */
  const retryOwnWrites = async (
    rows: RxReplicationWriteToMasterRow<LocalEntry>[],
    result: ReplicationPushResponse,
    sent: Set<string>,
  ): Promise<ReplicationPushResponse> => {
    const own = ownWriteConflicts(rows, result.conflicts, sent);

    if (!own.length) return result;

    const retry = await call<ReplicationPushResponse>(SyncOperation.Push, {
      schemaVersion: 1,
      rows: own.map(({ index, conflict }) => ({
        assumedMaster: conflict.serverDocument,
        proposed: compactEntry(rows[index]!.newDocumentState.entry),
      })),
    });
    const retried = new Set(own.map(({ conflict }) => conflict));
    const issues = [
      ...(result.issues ?? []),
      ...(retry.issues ?? []).map((issue) =>
        issue.path[0] === 'rows' && typeof issue.path[1] === 'number'
          ? { ...issue, path: ['rows', own[issue.path[1]]!.index, ...issue.path.slice(2)] }
          : issue,
      ),
    ];

    return {
      ...result,
      conflicts: [
        ...result.conflicts.filter((conflict) => !retried.has(conflict)),
        ...retry.conflicts,
      ],
      ...(issues.length ? { issues } : {}),
    };
  };
  const state = replicateRxCollection<LocalEntry, Checkpoint>({
    collection: database.entries,
    replicationIdentifier: `filecab:${new URL(apiOrigin).origin}:owner:${binding.ownerId}:schema:1:generation:${binding.generation}`,
    live: true,
    retryTime: 10000,
    waitForLeadership: false,
    pull: {
      batchSize: 100,
      initialCheckpoint: binding.initialCheckpoint ?? undefined,
      handler: async (checkpoint, batchSize) => {
        await navigator.locks.request(`${database.name}:write`, () => recoverLocalMerges(database));
        const documents = new Map<string, ServerEntry>();
        let next: Checkpoint | null = checkpoint ?? null;
        // RxDB treats a short batch as exhausted; consume further server pages when
        // repeated revisions collapse to fewer documents than the transport limit.
        let more = true;
        while (more && documents.size < batchSize) {
          const result: ReplicationPullResponse = await call(SyncOperation.Pull, {
            schemaVersion: 1,
            checkpoint: next,
            limit: batchSize - documents.size,
          });
          for (const document of result.documents) {
            documents.delete(document.entryId);
            documents.set(document.entryId, document);
          }
          next = result.checkpoint;
          more = result.hasMore;
        }
        const local = await readCollection(database.entries);

        return {
          documents: [...documents.values()].map((entry) =>
            masterRow(
              entry,
              local.find((row) => row.entryId === entry.entryId),
            ),
          ),
          checkpoint: next!,
        };
      },
    },
    push: {
      batchSize: 50,
      modifier: (row) =>
        row._deleted ||
        (row.entry.serverVersion !== null && row.localRevision === binding.seedRevision)
          ? null
          : row,
      handler: async (pushed) => {
        const sent = await sentEntryIds(
          database,
          pushed.map((row) => row.newDocumentState.entryId),
        );
        // A deleted entry that no push request ever carried and no pull brought is not on the
        // server, so it has nothing to delete. A deletion after a sent create goes, also when the
        // create lost its answer: the server conflict of the own create leads to a retry with the
        // server version. A deletion of an entry that the server does not have is accepted as a
        // deleted entry, which changes nothing.
        const rows = pushed.filter(
          (row) =>
            row.assumedMasterState ||
            !row.newDocumentState.entry.deleted ||
            row.newDocumentState.entry.serverVersion !== null ||
            sent.has(row.newDocumentState.entryId),
        );

        if (!rows.length) return [];

        await navigator.locks.request(`${database.name}:write`, () => recoverLocalMerges(database));
        // Validate the persisted pull position before every upload, including retries
        // after long offline periods. Never upload first after history was pruned.
        const checkpoint = await getLastCheckpointDoc<LocalEntry, Checkpoint>(
          state.internalReplicationState!,
          'down',
        );
        await call<ReplicationPullResponse>(SyncOperation.Pull, {
          schemaVersion: 1,
          checkpoint: checkpoint ?? binding.initialCheckpoint,
          limit: 1,
        });
        const orderedRows = [...rows].sort(
          (a, b) =>
            Number(b.newDocumentState.entry.deleted) - Number(a.newDocumentState.entry.deleted),
        );
        const retainProblems = async (issues: ValidationIssue[]) => {
          const retained: (typeof orderedRows)[number][] = [];

          for (const [index, problem] of rowProblems(issues)) {
            const row = orderedRows[index];

            if (!row) continue;

            await retainIntent(
              database,
              binding.ownerId,
              row.newDocumentState.entry,
              {
                entryId: row.newDocumentState.entryId,
                reason: ConflictReason.Version,
                serverDocument: row.assumedMasterState?.entry.serverVersion
                  ? (row.assumedMasterState.entry as Entry & { serverVersion: string })
                  : null,
              },
              'validation',
              problem,
            );
            retained.push(row);
          }

          return retained;
        };
        let result: ReplicationPushResponse;

        await markSentEntries(database, orderedRows, sent);

        try {
          result = await call<ReplicationPushResponse>(SyncOperation.Push, {
            schemaVersion: 1,
            rows: orderedRows.map((row) => {
              const proposed = row.newDocumentState.entry;
              const knownMaster = row.assumedMasterState?.entry;
              // Snapshot rows have a server version before RxDB has an assumed master.
              const baseline = binding.seedRevision === undefined ? null : proposed;
              const assumedMaster = knownMaster?.serverVersion ? knownMaster : baseline;

              // The server owns the snapshot of a linked entry, so the push omits it.
              return {
                assumedMaster: assumedMaster?.serverVersion ? compactEntry(assumedMaster) : null,
                proposed: compactEntry(proposed),
              };
            }),
          });
          result = await retryOwnWrites(orderedRows, result, sent);
        } catch (error) {
          const diagnostic = syncDiagnostic(error);

          // Request-shape failures reject the whole batch, so the rows stay queued for retry.
          if (diagnostic.code === ApiErrorCode.ValidationError)
            await retainProblems(diagnostic.issues ?? []);

          throw error;
        }
        const conflicts: WithDeleted<LocalEntry>[] = [];

        // Rejected rows return to their known master so they stop blocking later pushes;
        // the retained intent keeps the user's change for recovery.
        for (const row of await retainProblems(result.issues ?? []))
          conflicts.push(
            masterRow(
              row.assumedMasterState?.entry.serverVersion
                ? row.assumedMasterState.entry
                : { ...row.newDocumentState.entry, serverVersion: null, deleted: true },
              row.newDocumentState,
            ),
          );

        for (const compact of result.conflicts) {
          const row = rows.find(
            (candidate) => candidate.newDocumentState.entryId === compact.entryId,
          )!;
          // A compact server document of a linked entry takes the local snapshot until the pull.
          const conflict = {
            ...compact,
            serverDocument:
              compact.serverDocument &&
              withSnapshot(
                compact.serverDocument,
                (row.assumedMasterState ?? row.newDocumentState).entry.snapshot,
              ),
          };
          await retainIntent(database, binding.ownerId, row.newDocumentState.entry, conflict);
          conflicts.push(
            masterRow(
              conflict.serverDocument ?? {
                ...row.newDocumentState.entry,
                serverVersion: null,
                deleted: true,
              },
              row.newDocumentState,
            ),
          );
        }
        // Accepted writes receive authoritative versions/timestamps through pull.
        state.reSync();

        return conflicts;
      },
    },
  });
  state.active$.subscribe((active) => {
    if (!reset && active) status({ phase: 'syncing' });
  });
  state.error$.subscribe((error) => {
    if (reset) return;

    const diagnostic = syncDiagnostic(error);
    console.warn('[Filecab sync]', diagnostic);
    status({ phase: 'failed', error: diagnostic.code, diagnostic });
  });
  state.sent$.subscribe(() => {
    if (!reset) status({ phase: 'syncing' });
  });
  state.subs.push(
    state.active$.subscribe((active) => {
      if (!active && !reset) {
        void state
          .awaitInSync()
          .then(() => {
            if (!state.isStopped() && !reset) status({ phase: 'idle' });
          })
          .catch(() => {});
      }
    }),
  );

  return state;
}
