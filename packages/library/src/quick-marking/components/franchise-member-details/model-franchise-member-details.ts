import type { MarkGroupMember, MarkGroupMemberActions } from '../../models/mark-group-member';

/** Supplies the nested details of one member. */
export interface FranchiseMemberDetailsProps extends MarkGroupMemberActions {
  member: MarkGroupMember;
  onBack: () => void;
}
