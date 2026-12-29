import type { MarkDecisionKind, Status } from '@filecab/contracts';

/** Names the kind of the decision badge on the poster. */
export enum MarkCardBadgeKind {
  Status = 'status',
  /** An entry without a status. */
  InLibrary = 'in-library',
  Decision = 'decision',
}

/** The decision badge on the poster. */
export type MarkCardBadgeData =
  | { kind: MarkCardBadgeKind.Status; status: Status }
  | { kind: MarkCardBadgeKind.InLibrary }
  | { kind: MarkCardBadgeKind.Decision; decision: MarkDecisionKind };

/** Configures the decision badge. */
export interface MarkCardBadgeProps {
  badge: MarkCardBadgeData;
}
