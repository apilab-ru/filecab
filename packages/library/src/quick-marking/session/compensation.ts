import { MarkSubjectKind } from '@filecab/contracts';
import { sameEntryValues } from './entry-values';
import type { MarkSessionPorts } from './models/mark-session-ports';
import {
  type MarkChange,
  MarkChangeKind,
  type MarkConflict,
  type MarkDecisionChange,
  type MarkEntryChange,
  type MarkSessionRecord,
  type MarkUndoOperation,
} from './models/mark-session-state';
import {
  addKey,
  entryValues,
  removeLibraryEntry,
  sameEntryState,
  setKnownDecision,
  setKnownEntry,
} from './session-writer';
import { itemCatalogIds, subjectKeyText, titleDecisionKey } from './subject-key';

/** Returns the catalog ID of a change: the title of an entry or of a title decision, or null. */
function changeCatalogId(change: MarkChange): string | null {
  if (change.kind === MarkChangeKind.Entry) return change.catalogId;

  return change.subjectKind === MarkSubjectKind.Title ? change.subjectId : null;
}

/** Returns the item key of a change: the title, the franchise or the franchise of a member. */
function changeItemKey(record: MarkSessionRecord, change: MarkChange): string {
  const subject = changeSubjectKey(change);
  const catalogId = changeCatalogId(change);
  const item = record.items.find(
    (candidate) =>
      candidate.key === subject ||
      (catalogId !== null && itemCatalogIds(candidate).includes(catalogId)),
  );

  return item?.key ?? subject;
}

/**
 * Restores the entry state before a change. A current state that differs from the change result
 * is a newer edit from elsewhere: it stays, and the result is false.
 */
async function revertEntry(
  ports: MarkSessionPorts,
  record: MarkSessionRecord,
  change: MarkEntryChange,
): Promise<boolean> {
  const current = await ports.library.read(change.catalogId);
  const known = record.state.entries[change.catalogId];

  // Undo of an add must not remove what the owner wrote in the entry elsewhere.
  const annotated = change.before === null && current?.annotated;

  if (
    annotated ||
    !sameEntryState(known, current) ||
    !sameEntryValues(entryValues(known), change.after)
  ) {
    setKnownEntry(record, change.catalogId, current);

    return false;
  }

  if (change.before === null) {
    if (current) await removeLibraryEntry(ports, current);

    setKnownEntry(record, change.catalogId, null);

    return true;
  }

  if (current) {
    setKnownEntry(
      record,
      change.catalogId,
      await ports.library.update(current.entryId, change.before),
    );

    return true;
  }

  const created = await ports.library.create(change.catalogId, record.category, change.before);

  setKnownEntry(record, change.catalogId, created);
  addKey(record.state.addedEntryIds, created.entryId);

  return true;
}

/** Tells whether the title or a member of the franchise has an active entry. */
function hasEntry(record: MarkSessionRecord, change: MarkDecisionChange): boolean {
  const { entries } = record.state;

  if (change.subjectKind === MarkSubjectKind.Title) return entries[change.subjectId] !== undefined;

  const item = record.items.find((candidate) => candidate.key === subjectKeyText(change));

  return item !== undefined && itemCatalogIds(item).some((catalogId) => entries[catalogId]);
}

/**
 * Restores the decision before a change. An unsent write over an acknowledged value goes away
 * locally. Otherwise a compensating write sends the previous value. A newer decision from
 * elsewhere stays, and the result is false.
 */
async function revertDecision(
  ports: MarkSessionPorts,
  record: MarkSessionRecord,
  change: MarkDecisionChange,
): Promise<boolean> {
  // An entry that Undo kept and a private decision exclude each other, so the decision stays clear.
  if (change.before !== null && hasEntry(record, change)) return true;

  const key = { subjectKind: change.subjectKind, subjectId: change.subjectId };
  const current = await ports.decisions.read(key);

  if (current.decision !== change.after) {
    setKnownDecision(record, key, current.decision);

    return false;
  }

  // An unsent write over an acknowledged value goes away locally. When a request has carried it
  // meanwhile, the discard changes nothing, and a compensating write follows.
  const discarded = !current.sent && change.beforeSent && (await ports.decisions.discard(key));

  if (!discarded) await ports.decisions.write(key, change.before);

  setKnownDecision(record, key, change.before);

  return true;
}

/** Returns the subject key of a change for a conflict report. */
function changeSubjectKey(change: MarkChange): string {
  if (change.kind === MarkChangeKind.Entry)
    return subjectKeyText(titleDecisionKey(change.catalogId));

  return subjectKeyText(change);
}

/**
 * Reverts the changes of an operation in reverse order and removes each reverted change from it.
 * A failed write throws and leaves the rest of the operation for a retry. A newer edit from
 * elsewhere stays and gives a conflict.
 */
export async function revertOperation(
  ports: MarkSessionPorts,
  record: MarkSessionRecord,
  operation: MarkUndoOperation,
  conflicts: MarkConflict[],
) {
  for (let change = operation.changes.at(-1); change; change = operation.changes.at(-1)) {
    const reverted =
      change.kind === MarkChangeKind.Entry
        ? await revertEntry(ports, record, change)
        : await revertDecision(ports, record, change);

    operation.changes.pop();

    if (!reverted) {
      const itemKey = changeItemKey(record, change);

      addKey(record.state.externalKeys, itemKey);
      conflicts.push({ itemKey, subjectKey: changeSubjectKey(change) });
    }
  }
}
