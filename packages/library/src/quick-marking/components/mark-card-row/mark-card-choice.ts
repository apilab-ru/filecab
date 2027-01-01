import { MarkDecisionKind, MarkSubjectKind, Status } from '@filecab/contracts';
import type { MarkCardData } from '../mark-card/model-mark-card';
import { MarkCardChoice } from './model-mark-card-row';

/** The menu choice of each library status. The other statuses check no menu item. */
const MARK_CARD_CHOICE_BY_STATUS: Partial<Record<Status, MarkCardChoice>> = {
  [Status.Complete]: MarkCardChoice.Seen,
  [Status.Process]: MarkCardChoice.Watching,
  [Status.Planned]: MarkCardChoice.WantToWatch,
  [Status.Drop]: MarkCardChoice.Dropped,
};

/** The menu choice of each private decision. */
const MARK_CARD_CHOICE_BY_DECISION: Record<MarkDecisionKind, MarkCardChoice> = {
  [MarkDecisionKind.Skipped]: MarkCardChoice.NotSeen,
  [MarkDecisionKind.Unsure]: MarkCardChoice.Unsure,
};

/**
 * Returns the current choice of an item, which its menu shows as checked. A group shows only its
 * group decision: the panel owns the choices of its members.
 */
export function markCardChoice(card: MarkCardData): MarkCardChoice | null {
  const status = Object.values(card.outcome.statuses)[0];

  if (card.subjectKind === MarkSubjectKind.Title && status) {
    return MARK_CARD_CHOICE_BY_STATUS[status] ?? null;
  }

  return card.outcome.decision ? MARK_CARD_CHOICE_BY_DECISION[card.outcome.decision] : null;
}
