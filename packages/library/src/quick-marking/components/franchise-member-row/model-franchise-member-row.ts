import { ReleaseState } from '@filecab/contracts';
import type { MarkGroupMember, MarkGroupMemberActions } from '../../models/mark-group-member';

/** Tells whether the Seen mark is fixed: an entry from elsewhere, or a title not released yet. */
export function memberLocked({ entry, releaseState }: MarkGroupMember): boolean {
  return entry ? !entry.removable : releaseState === ReleaseState.Announced;
}

/** Supplies one member row and its actions. */
export interface FranchiseMemberRowProps extends Pick<
  MarkGroupMemberActions,
  'onToggle' | 'onRestore' | 'onRetry'
> {
  member: MarkGroupMember;
  /** True to focus the title, after Back from the member details. */
  focused: boolean;
  onOpen: (catalogId: string) => void;
}
