import type { SyncAccountIssue } from './sync-account-issue';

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
}
