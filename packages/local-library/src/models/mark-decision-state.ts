import type { MarkDecisionKind } from '@filecab/contracts';

/** The current local decision of a key, for the session engine. */
export interface MarkDecisionState {
  /** Null when the key has no decision or has a pending clear. */
  decision: MarkDecisionKind | null;
  /**
   * False only while a pending local write has not left the device. Such a write can be
   * discarded. A sent write needs a compensating write.
   */
  sent: boolean;
}
