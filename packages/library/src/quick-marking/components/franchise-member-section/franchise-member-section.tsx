import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { FranchiseMemberRow } from '../franchise-member-row/franchise-member-row';
import {
  FRANCHISE_SECTION_LABELS,
  type FranchiseMemberSectionProps,
} from './model-franchise-member-section';
import './franchise-member-section.scss';

/** Shows a heading with the member count, which opens and closes the member rows. */
export function FranchiseMemberSection({
  section,
  members,
  expanded,
  onExpandedChange,
  focusedId,
  ...actions
}: FranchiseMemberSectionProps) {
  const { t } = useTranslation();
  const listId = useId();

  return (
    <section className="franchise-member-section">
      <button
        type="button"
        className="franchise-member-section__heading"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        onClick={() => onExpandedChange(!expanded)}
      >
        <span>
          {t(FRANCHISE_SECTION_LABELS[section])} · {members.length}
        </span>
        <Icon name={expanded ? IconName.Down : IconName.Next} />
      </button>
      {expanded && (
        <ul className="franchise-member-section__list" id={listId}>
          {members.map((member) => (
            <FranchiseMemberRow
              key={member.catalogId}
              member={member}
              focused={member.catalogId === focusedId}
              {...actions}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
