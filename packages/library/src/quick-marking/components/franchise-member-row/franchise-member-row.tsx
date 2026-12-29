import { useTranslation } from 'react-i18next';
import { FranchiseMemberState } from '../franchise-member-state/franchise-member-state';
import { FranchiseMemberFacts } from '../franchise-member-facts/franchise-member-facts';
import { FranchisePoster } from '../franchise-poster/franchise-poster';
import { memberLocked, type FranchiseMemberRowProps } from './model-franchise-member-row';
import './franchise-member-row.scss';

/** Shows one member with its facts, its state and the Seen checkbox. */
export function FranchiseMemberRow({
  member,
  focused,
  onOpen,
  onToggle,
  onRestore,
  onRetry,
}: FranchiseMemberRowProps) {
  const { t } = useTranslation();
  const { catalogId, title, entry } = member;

  return (
    <li className="franchise-member-row">
      <FranchisePoster snapshot={member.snapshot} />
      <div className="franchise-member-row__body">
        <button
          type="button"
          className="franchise-member-row__title"
          autoFocus={focused}
          onClick={() => onOpen(catalogId)}
        >
          {title}
        </button>
        <FranchiseMemberFacts member={member} />
        <FranchiseMemberState member={member} onRestore={onRestore} onRetry={onRetry} />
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
