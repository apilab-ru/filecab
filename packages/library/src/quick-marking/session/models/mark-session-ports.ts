import type {
  Category,
  Format,
  MarkDecisionKey,
  MarkDecisionKind,
  MarkSession,
  MarkSessionRequest,
  Status,
} from '@filecab/contracts';
import type { MarkSessionRecord } from './mark-session-state';

/** Holds the library fields that quick marking writes and restores. */
export interface MarkEntryValues {
  status: Status | null;
  /** Null means unknown progress and differs from 0. */
  progress: number | null;
  rating: number;
}

/** Tells the current active library entry of a title. */
export interface MarkLibraryEntry extends MarkEntryValues {
  entryId: string;
  /**
   * True when the entry has an own title, a comment or a source. Marking never writes them, so the
   * engine does not remove such an entry. The modification time cannot tell this: the server also
   * changes it when it accepts a write.
   */
  annotated: boolean;
  /** True once a request has carried the entry. False for a created entry not yet pushed. */
  sent: boolean;
}

/** Starts a session on the server. `POST /api/v1/library/mark-sessions`. */
export interface MarkSessionServerPort {
  start(request: MarkSessionRequest): Promise<MarkSession>;
}

/** Reads and writes library entries through the ordinary entries collection and its replication. */
export interface MarkLibraryPort {
  /** Returns the active entry of a catalog title, or null. A deleted entry gives null. */
  read(catalogId: string): Promise<MarkLibraryEntry | null>;
  /**
   * Returns the active entries of many catalog titles in one read, keyed by catalog ID. A title
   * without an entry has none. Without it, the session reads each title alone.
   */
  readMany?(catalogIds: string[]): Promise<Map<string, MarkLibraryEntry>>;
  /** Creates an entry of the catalog title. */
  create(catalogId: string, category: Category, values: MarkEntryValues): Promise<MarkLibraryEntry>;
  /** Changes the fields of an entry. Undo also uses it as the compensating write. */
  update(entryId: string, values: MarkEntryValues): Promise<MarkLibraryEntry>;
  /**
   * Removes a created entry that no request has carried, with its queued write. Sends nothing.
   * Returns false, and changes nothing, when a request has already carried the entry.
   */
  discard(entryId: string): Promise<boolean>;
  /** Deletes an entry that the server has: the compensating write of a sent create. */
  delete(entryId: string): Promise<void>;
}

/** Tells the current local private decision of one key. */
export interface MarkStoredDecision {
  /** Null when the key has no decision or a clear. */
  decision: MarkDecisionKind | null;
  /** True once a request has carried the last write of the key. False while it waits to be sent. */
  sent: boolean;
}

/** Reads and writes private decisions through the local decision repository. */
export interface MarkDecisionPort {
  /** Returns the decision of the key. A key without a record gives `{ decision: null, sent: true }`. */
  read(key: MarkDecisionKey): Promise<MarkStoredDecision>;
  /** Sets or, with null, clears the decision. The write stays queued until acknowledged. */
  write(key: MarkDecisionKey, decision: MarkDecisionKind | null): Promise<void>;
  /**
   * Removes the unsent write of the key. The key returns to the acknowledged value. Returns false,
   * and changes nothing, when a request has already carried the write.
   */
  discard(key: MarkDecisionKey): Promise<boolean>;
}

/** Tells the loaded catalog facts of one title that the marking rules need. */
export interface MarkTitleFacts {
  format: Format | null;
  episodeCount: number | null;
}

/** Reads the loaded snapshots of the session titles. */
export interface MarkCatalogPort {
  /** Returns the facts of each known catalog ID. An unknown ID has no key. */
  facts(catalogIds: string[]): Promise<Record<string, MarkTitleFacts>>;
}

/**
 * Keeps one unfinished session for each filter combination on the device. Tabs of one browser
 * share it.
 */
export interface MarkSessionStoragePort {
  /**
   * Runs the task while no other tab or engine runs a task of the same filter key, for example
   * with the Web Locks API. The engine reads, changes and saves the record inside it.
   */
  exclusive<T>(filterKey: string, task: () => Promise<T>): Promise<T>;
  load(filterKey: string): Promise<MarkSessionRecord | null>;
  save(record: MarkSessionRecord): Promise<void>;
  remove(filterKey: string): Promise<void>;
}

/** Connects the session engine to the server, the local collections and the clock. */
export interface MarkSessionPorts {
  server: MarkSessionServerPort;
  library: MarkLibraryPort;
  decisions: MarkDecisionPort;
  catalog: MarkCatalogPort;
  storage: MarkSessionStoragePort;
  /** Epoch milliseconds. */
  now: () => number;
}
