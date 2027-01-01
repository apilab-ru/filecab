import { useRef } from 'react';
import { MarkDecisionKind } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { markCardName } from '../../domain/session-views';
import { MARK_DECISION_LABEL_KEYS } from '../../models/mark-labels';
import { FranchiseMemberState } from '../franchise-member-state/franchise-member-state';
import { FranchiseMemberFacts } from '../franchise-member-facts/franchise-member-facts';
import { FranchisePoster } from '../franchise-poster/franchise-poster';
import {
  memberLocked,
  memberUndecided,
  type FranchiseMemberRowProps,
} from './model-franchise-member-row';
import './franchise-member-row.scss';

/** Shows one member with its facts, its state, Not seen and the Seen checkbox. */
export function FranchiseMemberRow({
  member,
  focused,
  onOpen,
  onToggle,
  onDecide,
  onRestore,
  onRetry,
}: FranchiseMemberRowProps) {
  const { t } = useTranslation();
  const { catalogId, title, entry } = member;
  const titleButton = useRef<HTMLButtonElement>(null);

  /** Saves Not seen. The button goes away after the save, so the focus moves to the row title. */
  const markNotSeen = () => {
    titleButton.current?.focus({ preventScroll: true });
    onDecide(catalogId, MarkDecisionKind.Skipped);
  };

  return (
    <li className="franchise-member-row">
      <FranchisePoster snapshot={member.snapshot} />
      <div className="franchise-member-row__body">
        <button
          ref={titleButton}
          type="button"
          className="franchise-member-row__title"
          autoFocus={focused}
          onClick={() => onOpen(catalogId)}
        >
          {title}
        </button>
        <FranchiseMemberFacts member={member} />
        <FranchiseMemberState member={member} onRestore={onRestore} onRetry={onRetry} />
        {memberUndecided(member) && (
          <button
            type="button"
            className="franchise-member-row__not-seen"
            aria-label={t('quickMarkingGroupNotSeenTitle', {
              title: markCardName(title, member.year),
            })}
            onClick={markNotSeen}
          >
            {t(MARK_DECISION_LABEL_KEYS[MarkDecisionKind.Skipped])}
          </button>
        )}
      </div>
      <input
        type="checkbox"
        className="franchise-member-row__check"
        aria-label={t('quickMarkingGroupSeenTitle', { title })}
        checked={entry !== null}
        disabled={memberLocked(member)}
        onChange={(event) => onToggle(catalogId, event.target.checked)}
      />
    </li>
  );
}
