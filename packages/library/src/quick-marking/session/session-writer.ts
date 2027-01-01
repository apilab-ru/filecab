import {
  type MarkDecisionKey,
  type MarkDecisionKind,
  type MarkSessionItem,
  MarkSubjectKind,
} from '@filecab/contracts';
import { sameEntryValues } from './entry-values';
import type {
  MarkEntryValues,
  MarkLibraryEntry,
  MarkSessionPorts,
} from './models/mark-session-ports';
import {
  MarkActionStatus,
  MarkChangeKind,
  type MarkConflict,
  type MarkKnownEntry,
  type MarkSessionRecord,
  type MarkUndoOperation,
} from './models/mark-session-state';
import { addedInSession } from './item-outcome';
import { itemCatalogIds, itemDecisionKey, subjectKeyText, titleDecisionKey } from './subject-key';

/** Returns the entry fields of a known or a read entry, or null. */
export function entryValues(
  entry: MarkKnownEntry | MarkLibraryEntry | null | undefined,
): MarkEntryValues | null {
  if (!entry) return null;

  return { status: entry.status, progress: entry.progress, rating: entry.rating };
}

/**
 * Returns true when the known entry is still the current entry: the same entry with the same
 * marking fields. An acknowledged write is not an edit, so it does not make them differ.
 */
export function sameEntryState(
  known: MarkKnownEntry | undefined,
  current: MarkLibraryEntry | null,
): boolean {
  if (!known || !current) return !known && !current;

  return (
    known.entryId === current.entryId && sameEntryValues(entryValues(known), entryValues(current))
  );
}

/**
 * Removes an active entry. An entry that no request has carried goes away locally. Otherwise, and
 * when the local removal comes too late, a compensating delete goes to the server.
 */
export async function removeLibraryEntry(ports: MarkSessionPorts, entry: MarkLibraryEntry) {
  if (!entry.sent && (await ports.library.discard(entry.entryId))) return;

  await ports.library.delete(entry.entryId);
}

/** Returns the decision keys of an item: the item and, for a franchise, each member. */
export function itemDecisionKeys(item: MarkSessionItem): MarkDecisionKey[] {
  const members =
    item.subjectKind === MarkSubjectKind.Franchise
      ? item.members.map((member) => titleDecisionKey(member.catalogId))
      : [];

  return [itemDecisionKey(item), ...members];
}

/** Adds a key to a key list once. */
export function addKey(keys: string[], key: string) {
  if (!keys.includes(key)) keys.push(key);
}

/** Sets the known entry of a title from a read. */
export function setKnownEntry(
  record: MarkSessionRecord,
  catalogId: string,
  entry: MarkLibraryEntry | null,
) {
  if (entry)
    record.state.entries[catalogId] = {
      entryId: entry.entryId,
      ...entryValues(entry)!,
    };
  else delete record.state.entries[catalogId];
}

/** Sets the known decision of a key. */
export function setKnownDecision(
  record: MarkSessionRecord,
  key: MarkDecisionKey,
  decision: MarkDecisionKind | null,
) {
  const text = subjectKeyText(key);

  if (decision) record.state.decisions[text] = decision;
  else delete record.state.decisions[text];
}

/**
 * Returns true when only this session changed the marking fields of the active entry of a title.
 * Each change starts from the result of the change before it. A gap is an edit from elsewhere, also
 * when a later change of this session kept a part of it, for example the score.
 */
function changedOnlyHere(record: MarkSessionRecord, catalogId: string): boolean {
  let latest: MarkEntryValues | null = null;
  let only = false;

  for (const change of record.undo.flatMap((operation) => operation.changes)) {
    if (change.kind !== MarkChangeKind.Entry || change.catalogId !== catalogId) continue;

    // A change without a previous entry starts a new entry of this session.
    only = change.before === null || (only && sameEntryValues(change.before, latest));
    latest = change.after;
  }

  return only && sameEntryValues(entryValues(record.state.entries[catalogId]), latest);
}

/**
 * Writes the changes of one operation and keeps the known state of the draft record current. Each
 * write records its change for Undo. A failed write throws, and the earlier changes stay recorded.
 */
export class MarkSessionWriter {
  /** One read of the entries of all session titles, for `observe`. Each entry write clears it. */
  private entryReads: Promise<Map<string, MarkLibraryEntry>> | null = null;

  constructor(
    private readonly ports: MarkSessionPorts,
    readonly record: MarkSessionRecord,
    readonly operation: MarkUndoOperation,
  ) {}

  /**
   * Reads the current entries and decisions of an item and compares them with the known state. A
   * difference is a change from another device or tab: the known state takes it, and the item
   * shows it. With `report` false the read only sets the starting state.
   */
  async observe(item: MarkSessionItem, report = true): Promise<MarkConflict[]> {
    const conflicts: MarkConflict[] = [];

    for (const catalogId of itemCatalogIds(item)) {
      const current = await this.readEntry(catalogId);

      if (sameEntryState(this.record.state.entries[catalogId], current)) continue;

      setKnownEntry(this.record, catalogId, current);
      conflicts.push({
        itemKey: item.key,
        subjectKey: subjectKeyText(titleDecisionKey(catalogId)),
      });
    }

    for (const key of itemDecisionKeys(item)) {
      const current = await this.ports.decisions.read(key);
      const text = subjectKeyText(key);

      if ((this.record.state.decisions[text] ?? null) === current.decision) continue;

      setKnownDecision(this.record, key, current.decision);
      conflicts.push({ itemKey: item.key, subjectKey: text });
    }

    if (!report) return [];

    if (conflicts.length > 0) addKey(this.record.state.externalKeys, item.key);

    return conflicts;
  }

  /**
   * Reads the active entry of a title. With a bulk read, the first call reads the entries of all
   * session titles, and the next calls use that read.
   */
  private async readEntry(catalogId: string): Promise<MarkLibraryEntry | null> {
    const { library } = this.ports;

    if (!library.readMany) return library.read(catalogId);

    this.entryReads ??= library.readMany(this.record.items.flatMap(itemCatalogIds));

    return (await this.entryReads).get(catalogId) ?? null;
  }

  /**
   * Returns the reason that an action must not remove the active entry of a title, or null. An
   * entry that this session did not add is protected. An entry of this session with a newer edit
   * from elsewhere is a conflict, also when an earlier refresh already took the edit.
   */
  async removalBlock(
    catalogId: string,
  ): Promise<MarkActionStatus.Protected | MarkActionStatus.Conflict | null> {
    const known = this.record.state.entries[catalogId];

    if (!known) return null;

    if (!addedInSession(this.record, catalogId)) return MarkActionStatus.Protected;

    if (!changedOnlyHere(this.record, catalogId)) return MarkActionStatus.Conflict;

    return (await this.readEntry(catalogId))?.annotated ? MarkActionStatus.Conflict : null;
  }

  /** Sets the library state of a title: new fields, or null for no entry. */
  async setEntry(catalogId: string, after: MarkEntryValues | null) {
    this.entryReads = null;
    const known = this.record.state.entries[catalogId];
    const before = entryValues(known);

    if (sameEntryValues(before, after)) return;

    if (after === null) {
      await this.removeEntry(catalogId);
    } else if (known) {
      setKnownEntry(this.record, catalogId, await this.ports.library.update(known.entryId, after));
    } else {
      const created = await this.ports.library.create(catalogId, this.record.category, after);

      setKnownEntry(this.record, catalogId, created);
      addKey(this.record.state.addedEntryIds, created.entryId);
    }

    this.operation.changes.push({ kind: MarkChangeKind.Entry, catalogId, before, after });
  }

  /**
   * Removes the active entry of a title. An entry that the server does not have goes away locally.
   * An entry that the server has gets a compensating delete.
   */
  async removeEntry(catalogId: string) {
    this.entryReads = null;
    const current = await this.ports.library.read(catalogId);

    if (current) await removeLibraryEntry(this.ports, current);

    setKnownEntry(this.record, catalogId, null);
  }

  /** Sets or, with null, clears a private decision. */
  async setDecision(key: MarkDecisionKey, after: MarkDecisionKind | null) {
    const before = this.record.state.decisions[subjectKeyText(key)] ?? null;

    if (before === after) return;

    const current = await this.ports.decisions.read(key);

    await this.ports.decisions.write(key, after);
    setKnownDecision(this.record, key, after);
    this.operation.changes.push({
      kind: MarkChangeKind.Decision,
      ...key,
      before,
      after,
      beforeSent: current.sent,
    });
  }

  /**
   * Adds or changes the entry of a title or a member. The conflicting decisions of the title and
   * of its group are cleared first, as the server disjoint rule does. Undo then removes the entry
   * before it restores a decision.
   */
  async addEntry(item: MarkSessionItem, catalogId: string, values: MarkEntryValues) {
    await this.setDecision(titleDecisionKey(catalogId), null);

    if (item.subjectKind === MarkSubjectKind.Franchise)
      await this.setDecision(itemDecisionKey(item), null);

    await this.setEntry(catalogId, values);
  }
}
