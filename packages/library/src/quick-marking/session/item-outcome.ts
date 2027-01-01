import type { MarkSessionItem, Status } from '@filecab/contracts';
import type {
  MarkItemOutcome,
  MarkSessionProgressCount,
  MarkSessionRecord,
} from './models/mark-session-state';
import { itemCatalogIds, itemDecisionKey, subjectKeyText } from './subject-key';

/** Returns the item of a key, or undefined. */
export function sessionItem(record: MarkSessionRecord, key: string): MarkSessionItem | undefined {
  return record.items.find((item) => item.key === key);
}

/**
 * Returns the current outcome of an item. A library entry of the title or of any franchise member
 * resolves the item. A decision of one member does not resolve the group.
 */
export function itemOutcome(record: MarkSessionRecord, item: MarkSessionItem): MarkItemOutcome {
  const statuses: Record<string, Status | null> = {};

  // An entry with a null status also handles the title or the group.
  for (const catalogId of itemCatalogIds(item)) {
    const entry = record.state.entries[catalogId];

    if (entry) statuses[catalogId] = entry.status;
  }

  const decision = record.state.decisions[subjectKeyText(itemDecisionKey(item))] ?? null;
  const failed = record.state.failedKeys.includes(item.key);

  return {
    // A failed operation never resolves an item, also when some of its writes are done.
    resolved: !failed && (decision !== null || Object.keys(statuses).length > 0),
    decision,
    statuses,
    external: record.state.externalKeys.includes(item.key),
    failed,
  };
}

/** Returns the resolved item keys in the frozen order. */
export function processedKeys(record: MarkSessionRecord): string[] {
  return record.items.filter((item) => itemOutcome(record, item).resolved).map((item) => item.key);
}

/** Returns the unanswered item keys in the frozen order. */
export function unansweredKeys(record: MarkSessionRecord): string[] {
  return record.items.filter((item) => !itemOutcome(record, item).resolved).map((item) => item.key);
}

/**
 * Returns the first unanswered item key in the frozen order, or null when all items are
 * answered. A view switch and a resume open this item.
 */
export function firstUnansweredKey(record: MarkSessionRecord): string | null {
  return unansweredKeys(record)[0] ?? null;
}

/**
 * Returns true when this session added the active entry of the title. Only these entries can be
 * removed by a later action. An entry from another device or from before the session is protected.
 */
export function addedInSession(record: MarkSessionRecord, catalogId: string): boolean {
  const entry = record.state.entries[catalogId];

  return entry !== undefined && record.state.addedEntryIds.includes(entry.entryId);
}

/**
 * Returns true when the library has the title or a member of the franchise, and this session added
 * none of these entries. A session that opens does not show such an item.
 */
export function inLibraryBefore(record: MarkSessionRecord, item: MarkSessionItem): boolean {
  const owned = itemCatalogIds(item).filter((catalogId) => record.state.entries[catalogId]);

  return owned.length > 0 && !owned.some((catalogId) => addedInSession(record, catalogId));
}

/** Returns the progress: resolved items once each, and the added entries separately. */
export function sessionProgress(record: MarkSessionRecord): MarkSessionProgressCount {
  const added = new Set(
    record.items.flatMap(itemCatalogIds).filter((catalogId) => addedInSession(record, catalogId)),
  );

  return { answered: processedKeys(record).length, total: record.items.length, added: added.size };
}
