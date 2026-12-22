import { ConnectState, LinkOutcome } from './models/sharing';

/** The state that shows each link result. */
const OUTCOME_STATES = {
  [LinkOutcome.Connected]: ConnectState.Connected,
  [LinkOutcome.AlreadyConnected]: ConnectState.AlreadyConnected,
  [LinkOutcome.NotConnected]: ConnectState.NotConnected,
  [LinkOutcome.Expired]: ConnectState.Expired,
  [LinkOutcome.Failed]: ConnectState.Failed,
} as const satisfies Record<LinkOutcome, ConnectState>;

/** The facts that select the connect page state. */
export interface ConnectInput {
  /** The session check or the ping is in progress. */
  checking: boolean;
  /** The session check did not get an answer. */
  sessionFailed: boolean;
  installed: boolean;
  extensionSignedIn: boolean;
  websiteSignedIn: boolean;
  outcome: LinkOutcome | null;
}

/** Selects the state of the connect extension page. */
export function selectConnectState({
  checking,
  sessionFailed,
  installed,
  extensionSignedIn,
  websiteSignedIn,
  outcome,
}: ConnectInput): ConnectState {
  if (checking) return ConnectState.Checking;

  if (!installed) return ConnectState.NoExtension;

  // The ping is older than a link result.
  if (outcome) return OUTCOME_STATES[outcome];

  if (extensionSignedIn) return ConnectState.AlreadyConnected;

  if (sessionFailed) return ConnectState.Failed;

  return websiteSignedIn ? ConnectState.Connecting : ConnectState.SignedOut;
}
