import { MarkMemberSection } from '../../session/franchise-members';
import type { MarkGroupMember } from '../../models/mark-group-member';
import type { FranchiseMemberRowProps } from '../franchise-member-row/model-franchise-member-row';

/** Maps a member group to its heading. */
export const FRANCHISE_SECTION_LABELS = {
  [MarkMemberSection.Series]: 'quickMarkingGroupSectionSeries',
  [MarkMemberSection.Films]: 'quickMarkingGroupSectionFilms',
  [MarkMemberSection.Specials]: 'quickMarkingGroupSectionSpecials',
} as const;

/** Supplies one collapsible member group. */
export interface FranchiseMemberSectionProps extends Pick<
  FranchiseMemberRowProps,
  'onOpen' | 'onToggle' | 'onDecide' | 'onRestore' | 'onRetry'
> {
  section: MarkMemberSection;
  members: MarkGroupMember[];
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** The member to focus after Back from its details, or null. */
  focusedId: string | null;
}
