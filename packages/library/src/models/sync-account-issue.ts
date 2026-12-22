/** Names why the signed-in account and the account of the device library do not match. */
export enum SyncAccountIssue {
  /** Nobody is signed in and the library is bound to an account. */
  SyncPaused = 'sync-paused',
  /** The signed-in account is not the account of the library. */
  AccountConflict = 'account-conflict',
}
