import type { ListSyncAdapter } from './list-sync-adapter';

/**
 * Configures external list adapters and the job poll interval. Null disables polling.
 * Without adapters, the adapters of the enabled providers are used.
 */
export interface ListSyncOptions {
  adapters?: ListSyncAdapter[];
  pollMs: number | null;
}

/** Injects the list sync options. */
export const LIST_SYNC_OPTIONS = Symbol('LIST_SYNC_OPTIONS');

/** Injects the external list adapters. */
export const LIST_SYNC_ADAPTERS = Symbol('LIST_SYNC_ADAPTERS');

/** Injects the cipher of the provider credentials, or null without an encryption key. */
export const LIST_SYNC_CREDENTIAL_CIPHER = Symbol('LIST_SYNC_CREDENTIAL_CIPHER');

/** Polls for list jobs every 2 seconds by default. */
export const DEFAULT_LIST_SYNC_OPTIONS: ListSyncOptions = { pollMs: 2000 };
