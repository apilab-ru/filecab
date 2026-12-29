import type { MarkDecisionKey, MarkDecisionKind } from '@filecab/contracts';

/** One local change of a private decision. A null decision clears the key. */
export interface MarkDecisionChange extends MarkDecisionKey {
  decision: MarkDecisionKind | null;
}
