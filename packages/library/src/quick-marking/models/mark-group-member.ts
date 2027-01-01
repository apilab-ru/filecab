import type { MarkDecisionKind, MarkSessionMember, Snapshot, Status } from '@filecab/contracts';

/** The library entry of a franchise member. */
export interface MarkGroupMemberEntry {
  status: Status | null;
  /** False for an entry that this session did not add. The group panel protects it. */
  removable: boolean;
}

/** One member of a franchise or film collection, ready to show in the group panel. */
export interface MarkGroupMember extends MarkSessionMember {
  title: string;
  originalTitle: string | null;
  /** Null when the device has no loaded snapshot of the member. */
  snapshot: Snapshot | null;
  /** Null when the member is not in the library. */
  entry: MarkGroupMemberEntry | null;
  /** The private decision of this member only. */
  decision: MarkDecisionKind | null;
  /** True when the last write of the member failed. */
  failed: boolean;
}

/** The actions on one franchise member. */
export interface MarkGroupMemberActions {
  /** Marks the member as Seen, or restores the prior state of a mark made here. */
  onToggle: (catalogId: string, checked: boolean) => void;
  onDecide: (catalogId: string, decision: MarkDecisionKind) => void;
  /** Clears the private decision of the member. */
  onRestore: (catalogId: string) => void;
  onRetry: (catalogId: string) => void;
}
