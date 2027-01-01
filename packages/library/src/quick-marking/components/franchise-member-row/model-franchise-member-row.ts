import { ReleaseState } from '@filecab/contracts';
import type { MarkGroupMember, MarkGroupMemberActions } from '../../models/mark-group-member';

/** Tells whether the Seen mark is fixed: an entry from elsewhere, or a title not released yet. */
export function memberLocked({ entry, releaseState }: MarkGroupMember): boolean {
  return entry ? !entry.removable : releaseState === ReleaseState.Announced;
}

/**
 * Tells whether the row offers Not seen: a released title without an entry and a decision. A title
 * of a future year is not released, also when its release state is unknown.
 */
export function memberUndecided({ entry, decision, releaseState, year }: MarkGroupMember): boolean {
  if (entry || decision || releaseState === ReleaseState.Announced) return false;

  return year === null || year <= new Date().getUTCFullYear();
}

/** Supplies one member row and its actions. */
export interface FranchiseMemberRowProps extends Pick<
  MarkGroupMemberActions,
  'onToggle' | 'onDecide' | 'onRestore' | 'onRetry'
> {
  member: MarkGroupMember;
  /** True to focus the title, after Back from the member details. */
  focused: boolean;
  onOpen: (catalogId: string) => void;
}
