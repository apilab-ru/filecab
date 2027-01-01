import type { CatalogBatchItem, MarkDecisionKey, MarkDecisionKind } from '@filecab/contracts';
import type { MarkSessionPorts } from '../session';

/** Tells whether the device can mark, or why not. */
export enum MarkAccess {
  Loading = 'loading',
  /** No account and an unbound library. */
  Guest = 'guest',
  /** The library has an owner whose session ended. */
  SignedOut = 'signedOut',
  /** Another account is signed in. */
  OtherAccount = 'otherAccount',
  Failed = 'failed',
  Ready = 'ready',
}

/** Names the two marking views. Mobile offers both. Desktop shows Grid. */
export enum MarkView {
  Grid = 'grid',
  Cards = 'cards',
}

/** Tells the loading state of the session of the current filters. */
export enum MarkLoadState {
  Loading = 'loading',
  Ready = 'ready',
  Failed = 'failed',
  Offline = 'offline',
}

/** The device data that the website supplies to the marking page of the signed-in owner. */
export interface MarkDeviceData {
  /** Keep the same object while the owner and the library stay. */
  ports: MarkSessionPorts;
  /** Calls the listener after each change of the entries or the decisions, not on subscribe. */
  watch(listener: () => void): () => void;
  /** Returns the loaded snapshots by catalog ID. An unknown or unread ID has no key. */
  loadTitles(catalogIds: string[]): Promise<Record<string, CatalogBatchItem>>;
  /** Returns the private decisions of the device, newest first. */
  listDecisions(): Promise<MarkListedDecision[]>;
}

/** One private decision of the device. */
export interface MarkListedDecision extends MarkDecisionKey {
  decision: MarkDecisionKind;
}
