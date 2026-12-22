import { IconName } from '@filecab/ui';
import type { MessageKey } from '../../models/message-key';
import { AccountStripState } from '../../models/account-strip-state';

/** The content and actions of the popup account strip. */
export interface AccountStripProps {
  state: AccountStripState;
  /** The masked email of the library account, or null when it is unknown. */
  email: string | null;
  busy: boolean;
  /** A failed Switch library or Merge data. */
  error?: string;
  onSignIn: () => void;
  onClose: () => void;
  onSwitch: () => void;
  onMerge: () => void;
}

export const STRIP_ICONS: Record<AccountStripState, IconName> = {
  [AccountStripState.SignedOut]: IconName.Cloud,
  [AccountStripState.Paused]: IconName.Refresh,
  [AccountStripState.Conflict]: IconName.Refresh,
};

export const STRIP_TITLES = {
  [AccountStripState.SignedOut]: 'notSignedInTitle',
  [AccountStripState.Paused]: 'syncPausedTitle',
  [AccountStripState.Conflict]: 'syncPausedTitle',
} as const satisfies Record<AccountStripState, MessageKey>;
