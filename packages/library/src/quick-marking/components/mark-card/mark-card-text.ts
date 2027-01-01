import { MarkSubjectKind, titleFor, type Locale, type Snapshot } from '@filecab/contracts';
import { originalTitleOf } from '../../domain/session-views';
import {
  MarkCardBadgeKind,
  type MarkCardBadgeData,
} from '../mark-card-badge/model-mark-card-badge';
import type { MarkCardData } from './model-mark-card';

/** Returns the title of the locale and a snapshot title that differs from it. */
export function markCardTitles(
  snapshot: Snapshot | null,
  locale: Locale,
  untitled: string,
): { title: string; alternate: string | null } {
  const title = snapshot ? titleFor(snapshot, locale, untitled).text : untitled;

  return { title, alternate: originalTitleOf(snapshot, title) };
}

/**
 * Returns the decision badge of a card. A library status wins over a private decision. A group
 * with entries shows its series count instead of a badge.
 */
export function markCardBadge(card: MarkCardData): MarkCardBadgeData | null {
  const statuses = Object.values(card.outcome.statuses);

  if (card.subjectKind === MarkSubjectKind.Title && statuses.length > 0) {
    const status = statuses[0];

    return status
      ? { kind: MarkCardBadgeKind.Status, status }
      : { kind: MarkCardBadgeKind.InLibrary };
  }

  if (card.outcome.decision) {
    return { kind: MarkCardBadgeKind.Decision, decision: card.outcome.decision };
  }

  return null;
}
