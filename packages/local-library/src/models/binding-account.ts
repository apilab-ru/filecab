import type { AccountInfo } from '@filecab/contracts';

/** The signed-in account data that the device binding stores. */
export type BindingAccount = Pick<AccountInfo, 'ownerId' | 'email'>;
