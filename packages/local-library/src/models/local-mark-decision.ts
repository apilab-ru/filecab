import type { MarkDecisionKind, MarkSubjectKind } from '@filecab/contracts';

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
}
