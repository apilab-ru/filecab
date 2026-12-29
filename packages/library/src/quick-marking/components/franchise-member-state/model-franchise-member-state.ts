import type { MarkGroupMember, MarkGroupMemberActions } from '../../models/mark-group-member';

/** Supplies the member whose state shows, with Restore and Retry. */
export interface FranchiseMemberStateProps extends Pick<
  MarkGroupMemberActions,
  'onRestore' | 'onRetry'
> {
  member: MarkGroupMember;
}
