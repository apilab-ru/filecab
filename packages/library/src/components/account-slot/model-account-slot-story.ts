import { SyncAccountIssue } from '../../models/sync-account-issue';

/** The arguments of the account slot stories. */
export interface AccountSlotStoryArgs {
  signedIn: boolean;
  username: string | null;
  issue: SyncAccountIssue | null;
}
