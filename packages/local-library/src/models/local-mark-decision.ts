import type { MarkDecisionKind, MarkSubjectKind } from '@filecab/contracts';

/** A decision value that the server acknowledged. */
export interface LocalAcknowledgedMarkDecision {
  decision: MarkDecisionKind;
  /** The server time of the decision. */
  updatedAt: string;
}

/** A pending write that a request carried. */
export interface LocalSentMarkDecision {
  decision: MarkDecisionKind | null;
  /** The device time of the write. */
  updatedAt: string;
}

/**
 * Stores one private quick marking decision on the website. A null decision is a clear that the
 * server has not acknowledged yet. See specs/quick-marking.md#private-outcomes-and-local-state.
 */
export interface LocalMarkDecision {
  /** `title:<catalogId>` or `franchise:<franchise key>`. */
  key: string;
  subjectKind: MarkSubjectKind;
  subjectId: string;
  decision: MarkDecisionKind | null;
  /** ISO modification time. A retry sends the same time. */
  updatedAt: string;
  /** True until the server acknowledges the write. */
  pending: boolean;
  /**
   * True when a request carried the pending write, also a request without a known result. The
   * server may have applied it, so only a compensating write can undo it. True on a settled row.
   */
  sent: boolean;
  /**
   * The last value that the server acknowledged for the key of a pending row. Null when the
   * server has no decision of the key, and on a settled row.
   */
  acknowledged: LocalAcknowledgedMarkDecision | null;
  /**
   * The sent pending write that this unsent write replaced. A discard brings it back as a sent
   * pending write, so the device waits for its answer as the server does. Null otherwise.
   */
  replacedSent: LocalSentMarkDecision | null;
}
