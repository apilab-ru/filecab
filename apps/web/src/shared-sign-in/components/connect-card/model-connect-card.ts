import type { MessageKey } from '@filecab/library';
import { ConnectState } from '../../models/sharing';

/** The message of each state. */
export const CONNECT_MESSAGES = {
  [ConnectState.Checking]: 'connectChecking',
  [ConnectState.NoExtension]: 'connectNoExtension',
  [ConnectState.AlreadyConnected]: 'connectAlready',
  [ConnectState.SignedOut]: 'connectSignedOut',
  [ConnectState.Connecting]: 'connectConnecting',
  [ConnectState.Connected]: 'connectConnected',
  [ConnectState.NotConnected]: 'connectNotConnected',
  [ConnectState.Expired]: 'connectExpired',
  [ConnectState.Failed]: 'connectFailed',
} as const satisfies Record<ConnectState, MessageKey>;

/** The state of the connect page and its actions. */
export interface ConnectCardProps {
  state: ConnectState;
  /** The website account, or null when it has no known email. */
  email: string | null;
  onContinue: () => void;
  onRetry: () => void;
}
