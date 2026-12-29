import type { Snapshot } from '@filecab/contracts';
import type { MarkGroupMember, MarkGroupMemberActions } from './mark-group-member';
import type { MarkSeriesCount } from './mark-grid-item';

/** Supplies the content and the actions of the group panel. */
export interface FranchiseGroupContentProps extends MarkGroupMemberActions {
  title: string;
  /** The snapshot of the lead title, for the poster and the main description. */
  snapshot: Snapshot | null;
  /** The members in the chronological order of the session item. */
  members: MarkGroupMember[];
  seriesCount: MarkSeriesCount;
  /** The length of `seenAllSeriesIds`: 0 disables Seen all series. */
  seenAllCount: number;
  onSeenAll: () => void;
  /** Done, Close, Escape and a tap outside. */
  onClose: () => void;
}
