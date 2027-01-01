import { MarkDecisionKind, MarkSubjectKind, Status } from '@filecab/contracts';
import { IconName } from '@filecab/ui';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { MarkCard } from '../mark-card/mark-card';
import { markCardTitles } from '../mark-card/mark-card-text';
import { markCardName } from '../../domain/session-views';
import { MARK_DECISION_LABEL_KEYS } from '../../models/mark-labels';
import { MarkCardMenu } from '../mark-card-menu/mark-card-menu';
import type { MarkCardMenuItem } from '../mark-card-menu/model-mark-card-menu';
import { MarkSwipeRow } from '../mark-swipe-row/mark-swipe-row';
import { MarkSwipeTone, type MarkSwipeAction } from '../mark-swipe-row/model-mark-swipe-row';
import { markCardChoice } from './mark-card-choice';
import { MarkCardChoice, type MarkCardRowProps } from './model-mark-card-row';

/**
 * Shows one row of the Cards feed: the card, its swipe actions and its overflow menu. A title
 * swipes right for Seen and Rate and left for Not seen and Want to watch. A group swipes right for
 * Choose titles. A resolved or pending row does not swipe: its menu makes deliberate changes.
 */
function CardRow({ card, actions, nudge, onSwiped }: MarkCardRowProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { key } = card;
  const name = markCardName(markCardTitles(card.snapshot, locale, t('Untitled')).title, card.year);
  const group = card.subjectKind === MarkSubjectKind.Franchise;
  const choice = markCardChoice(card);
  const open = () => (group ? actions.onOpenGroup(key) : actions.onOpenDetails(key));

  /** Builds a swipe action with the title and the year in its accessible name. */
  function swipeAction(
    label: string,
    icon: IconName,
    tone: MarkSwipeTone,
    onSelect: () => void,
  ): MarkSwipeAction {
    return {
      label,
      name: t('quickMarkingCardsActionOf', { action: label, name }),
      icon,
      tone,
      onSelect,
    };
  }

  /** Builds a decision item of the menu. A second choice of the current decision clears it. */
  function decisionItem(id: MarkCardChoice, label: string, select: (key: string) => void) {
    return {
      id,
      label,
      checked: choice === id,
      onSelect: () => (choice === id ? actions.onClear(key) : select(key)),
    };
  }

  const seen = swipeAction(t('quickMarkingCardsSeen'), IconName.Check, MarkSwipeTone.Seen, () =>
    actions.onSeen(key),
  );
  const rate = swipeAction(t('quickMarkingCardsRate'), IconName.Star, MarkSwipeTone.Rate, () =>
    actions.onRate(key),
  );
  const chooseTitles = swipeAction(
    t('quickMarkingCardsChooseTitles'),
    IconName.List,
    MarkSwipeTone.Group,
    () => actions.onOpenGroup(key),
  );
  const notSeen = swipeAction(
    t(MARK_DECISION_LABEL_KEYS[MarkDecisionKind.Skipped]),
    IconName.Close,
    MarkSwipeTone.NotSeen,
    () => actions.onNotSeen(key),
  );
  const wantToWatch = swipeAction(
    t('quickMarkingCardsWantToWatch'),
    IconName.Plus,
    MarkSwipeTone.Plan,
    () => actions.onWantToWatch(key),
  );
  // Each member of a group has its own status, so the group menu has no Watching and no Dropped.
  const statuses: MarkCardMenuItem[] = group
    ? []
    : [
        decisionItem(MarkCardChoice.Watching, t(Status.Process), (item) =>
          actions.onStatus(item, Status.Process),
        ),
        decisionItem(MarkCardChoice.Dropped, t(Status.Drop), (item) =>
          actions.onStatus(item, Status.Drop),
        ),
      ];
  const decisions: MarkCardMenuItem[] = [
    decisionItem(MarkCardChoice.WantToWatch, wantToWatch.label, actions.onWantToWatch),
    ...statuses,
    decisionItem(MarkCardChoice.NotSeen, notSeen.label, actions.onNotSeen),
    decisionItem(
      MarkCardChoice.Unsure,
      t(MARK_DECISION_LABEL_KEYS[MarkDecisionKind.Unsure]),
      actions.onUnsure,
    ),
  ];
  const menu: MarkCardMenuItem[] = group
    ? [
        { id: 'choose', label: chooseTitles.label, checked: null, onSelect: chooseTitles.onSelect },
        ...decisions,
      ]
    : [
        decisionItem(MarkCardChoice.Seen, seen.label, actions.onSeen),
        { id: 'rate', label: rate.label, checked: null, onSelect: rate.onSelect },
        ...decisions,
        { id: 'details', label: t('quickMarkingCardsDetails'), checked: null, onSelect: open },
      ];

  return (
    <MarkSwipeRow
      itemKey={key}
      enabled={!card.outcome.resolved && !card.pending}
      right={
        group ? { primary: chooseTitles, secondary: null } : { primary: seen, secondary: rate }
      }
      left={{ primary: notSeen, secondary: wantToWatch }}
      nudge={nudge}
      onSwiped={onSwiped}
    >
      <MarkCard card={card} onOpen={open} onRetry={() => actions.onRetry(key)}>
        <MarkCardMenu name={name} items={menu} />
      </MarkCard>
    </MarkSwipeRow>
  );
}

/** Compares the values of a row, because each render of the session builds new card objects. */
function sameRow(previous: MarkCardRowProps, next: MarkCardRowProps): boolean {
  return (
    previous.actions === next.actions &&
    previous.nudge === next.nudge &&
    previous.onSwiped === next.onSwiped &&
    previous.card.snapshot === next.card.snapshot &&
    JSON.stringify({ ...previous.card, snapshot: null }) ===
      JSON.stringify({ ...next.card, snapshot: null })
  );
}

/** A row of the Cards feed that renders again only when its values change. */
export const MarkCardRow = memo(CardRow, sameRow);
