import type { EntryPatch, ServerEntry } from '@filecab/contracts';

/** Names the entry operations that the website shows before the server acknowledges them. */
export enum PendingChangeKind {
  Create = 'create',
  Update = 'update',
  Delete = 'delete',
  Restore = 'restore',
}

/** Adds a new entry, or an entry that an Undo restores, when the cache does not hold it. */
export interface PendingEntryChange {
  kind: PendingChangeKind.Create | PendingChangeKind.Restore;
  entryId: string;
  entry: ServerEntry;
}

/** Applies user fields to the displayed entry. */
export interface PendingUpdate {
  kind: PendingChangeKind.Update;
  entryId: string;
  patch: EntryPatch;
  /** The modification time that a semantic change shows. */
  at: string;
}

/** Hides the displayed entry. */
export interface PendingDelete {
  kind: PendingChangeKind.Delete;
  entryId: string;
}

/** Describes one unacknowledged library mutation as the variables of its mutation. */
export type PendingChange = PendingEntryChange | PendingUpdate | PendingDelete;

/** The version of an entry that only an unacknowledged create holds. */
export const OPTIMISTIC_VERSION = '0';
