import type {
  Category,
  MarkDecisionKind,
  MarkPeriod,
  MarkSessionItem,
  MarkSubjectKind,
  Status,
} from '@filecab/contracts';
import type { MarkEntryValues } from './mark-session-ports';

/** Names one reversible operation of the Undo stack. */
export enum MarkOperationKind {
  /** Seen, a library status, Not seen or Don't remember on one title or member. */
  Mark = 'mark',
  /** A score, also together with the Seen mark that it adds. */
  Rate = 'rate',
  /** A tap again on a mark made here: the prior state returns. */
  Clear = 'clear',
  /** A clear of a private decision, also of a decision from before the session. */
  Restore = 'restore',
  /** A bulk skip of a page or of the remaining items. */
  Skip = 'skip',
  /** A group command, for example Seen all series or Want to watch of a franchise. */
  Group = 'group',
}

/** Tells the result of one session action. */
export enum MarkActionStatus {
  /** All writes are done. */
  Applied = 'applied',
  /** The action changes nothing. */
  Unchanged = 'unchanged',
  /** The item has a newer change from another device or tab. The engine writes nothing. */
  Conflict = 'conflict',
  /** The item has a library entry that this session did not add. The engine protects it. */
  Protected = 'protected',
  /** The group has no released series, so the owner selects the titles. */
  NeedsSelection = 'needs-selection',
  /** A write failed. The item is not resolved by this write and offers Retry. */
  Failed = 'failed',
}

/** Names the kind of one change of an operation. */
export enum MarkChangeKind {
  Entry = 'entry',
  Decision = 'decision',
}

/** One library change of an operation. Null values mean no active entry. */
export interface MarkEntryChange {
  kind: MarkChangeKind.Entry;
  catalogId: string;
  before: MarkEntryValues | null;
  after: MarkEntryValues | null;
}

/** One private decision change of an operation. */
export interface MarkDecisionChange {
  kind: MarkChangeKind.Decision;
  subjectKind: MarkSubjectKind;
  subjectId: string;
  before: MarkDecisionKind | null;
  after: MarkDecisionKind | null;
  /** True when the server had acknowledged the value before the change. */
  beforeSent: boolean;
}

/** One change of an operation. */
export type MarkChange = MarkEntryChange | MarkDecisionChange;

/**
 * One reversible operation. Undo applies its changes in reverse order, so a decision returns
 * only after the entry that blocks it is gone.
 */
export interface MarkUndoOperation {
  kind: MarkOperationKind;
  /** The affected item keys. Undo revisits the first one. */
  itemKeys: string[];
  changes: MarkChange[];
}

/** The library entry that the engine knows for a title. */
export interface MarkKnownEntry extends MarkEntryValues {
  entryId: string;
  /** The `updatedAt` of the last read or write. */
  updatedAt: string;
}

/** The outcome state of a session. The engine owns the shape. */
export interface MarkSessionProgress {
  /** The active entries of the session titles and members, by catalog ID. */
  entries: Record<string, MarkKnownEntry>;
  /** The private decisions, by item key or `title:<catalogId>` of a member. */
  decisions: Record<string, MarkDecisionKind>;
  /** The items that another device or tab changed during the session. */
  externalKeys: string[];
  /** The items with a failed write that the owner has not retried or left. */
  failedKeys: string[];
  /** The IDs of the entries that this session created. Only these entries can be removed. */
  addedEntryIds: string[];
}

/**
 * One unfinished session of one filter combination. It has the shape of the local `markSessions`
 * collection.
 */
export interface MarkSessionRecord {
  /** The filter combination. See `markSessionFilterKey`. */
  key: string;
  category: Category;
  period: MarkPeriod;
  genre: string | null;
  country: string | null;
  /** The frozen items in the server order. */
  items: MarkSessionItem[];
  exhausted: boolean;
  /** The resolved item keys in the frozen order, each once. */
  processedKeys: string[];
  /** The reversible operations, the latest last. */
  undo: MarkUndoOperation[];
  state: MarkSessionProgress;
  /** Epoch milliseconds. */
  createdAt: number;
  updatedAt: number;
}

/** Tells an item change from another device or tab that the engine kept. */
export interface MarkConflict {
  itemKey: string;
  /** `title:<catalogId>` for an entry or a member decision, or the item key for a group decision. */
  subjectKey: string;
}

/** Returns the result of one session action. */
export interface MarkActionResult {
  status: MarkActionStatus;
  conflicts: MarkConflict[];
}

/** Returns the result of a bulk skip. */
export interface MarkSkipResult extends MarkActionResult {
  /** The number of items that the skip resolved. */
  count: number;
}

/** Returns the result of one Undo. */
export interface MarkUndoResult {
  /** False when the stack is empty. */
  undone: boolean;
  /** The item to revisit: Grid opens its page, Cards its row. */
  revisitKey: string | null;
  /** The newer changes that Undo kept. */
  conflicts: MarkConflict[];
  /** True when a compensating write failed. The operation stays on the stack for a retry. */
  failed: boolean;
}

/** Tells the current outcome of one item. */
export interface MarkItemOutcome {
  resolved: boolean;
  /** The private decision of the title or of the group. */
  decision: MarkDecisionKind | null;
  /** The library statuses of the title or of the franchise members, by catalog ID. */
  /** A null status is an entry without a status. It also handles the title or the group. */
  statuses: Record<string, Status | null>;
  external: boolean;
  failed: boolean;
}

/** Tells the progress of a session. */
export interface MarkSessionProgressCount {
  /** Resolved items, each once. A franchise counts once. */
  answered: number;
  total: number;
  /** Library entries that this session added. */
  added: number;
}

/** Holds the totals of the summary. Each item counts once. */
export interface MarkSessionSummary {
  /** Watched and Watching. */
  seen: number;
  planned: number;
  otherStatuses: number;
  notSeen: number;
  unsure: number;
  unanswered: number;
  /** The entry IDs that Rate added shows: entries added here as Watched without a score. */
  rateAddedEntryIds: string[];
}

/** Returns the result of a finalize request. */
export interface MarkFinalizeResult {
  /** False while failed items remain and the owner did not leave them unanswered. */
  finished: boolean;
  failedKeys: string[];
  summary: MarkSessionSummary;
}
