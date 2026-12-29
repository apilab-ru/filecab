import { Format } from '@filecab/contracts';
import type { MarkGroupMember } from '../../models/mark-group-member';

/** The formats that a member row names. The other formats have no label there. */
export const FRANCHISE_MEMBER_FORMATS: ReadonlySet<Format> = new Set([
  Format.Tv,
  Format.Movie,
  Format.Ova,
  Format.Ona,
  Format.Special,
]);

/** Supplies the member of a facts line. */
export interface FranchiseMemberFactsProps {
  member: MarkGroupMember;
}
