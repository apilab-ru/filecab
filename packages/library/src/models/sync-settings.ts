import type { SyncAccountIssue } from './sync-account-issue';
import type { SyncDisplayStatus } from './sync-display-status';

/** Supplies real synchronization state and actions from a client data adapter. */
export interface SyncSettings {
  enabled: boolean;
  working: boolean;
  online: boolean;
  message: string;
  lastSuccess: number | null;
  refresh: () => void;
  accountIssue: SyncAccountIssue | null;
  /** Email of the account that the library is bound to, or null when unbound or unknown. */
  bindingEmail: string | null;
  /** The account state and the library binding were read, so `accountIssue` is final. */
  known?: boolean;
  status?: SyncDisplayStatus;
  /** The translated failure of the last synchronization action. */
  error?: string;
  /** Replaces the library with the signed-in account. Set only on an account conflict. */
  switchLibrary?: () => void;
  /** Adds the library to the signed-in account. Set only on an account conflict. */
  mergeLibrary?: () => void;
}
