/** Names the step of an account deletion that failed. */
export enum AccountDeletionFailure {
  /** The server did not delete the account. The data did not change. */
  Server = 'server',
  /** The server deleted the account, but the device library stayed. */
  Device = 'device',
}

/** Reports a failed account deletion with the step that failed. */
export class AccountDeletionError extends Error {
  constructor(readonly failure: AccountDeletionFailure) {
    super(`Account deletion failed: ${failure}`);
    this.name = 'AccountDeletionError';
  }
}
