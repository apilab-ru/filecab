import { descriptionFor, MarkDecisionKind, ReleaseState } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import { descriptionSourceFor } from '../../../domain/description-source';
import { useInterfacePreferences } from '../../../hooks/use-interface-preferences';
import { DescriptionSource } from '../../../components/description-source/description-source';
import { FranchiseMemberFacts } from '../franchise-member-facts/franchise-member-facts';
import { FranchiseMemberState } from '../franchise-member-state/franchise-member-state';
import { MARK_DECISION_LABEL_KEYS } from '../../models/mark-labels';
import { memberLocked } from '../franchise-member-row/model-franchise-member-row';
import { FranchisePoster } from '../franchise-poster/franchise-poster';
import { MarkTitleFacts } from '../mark-title-facts/mark-title-facts';
import type { FranchiseMemberDetailsProps } from './model-franchise-member-details';
import './franchise-member-details.scss';

/**
 * Shows one member with its description and its own decisions, with Back to the group. A choice
 * also returns to the group, where the row shows the result.
 */
export function FranchiseMemberDetails({
  member,
  onBack,
  onToggle,
  onDecide,
  onRestore,
  onRetry,
}: FranchiseMemberDetailsProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { catalogId, snapshot, entry, decision, releaseState } = member;
  const announced = releaseState === ReleaseState.Announced;
  const description = snapshot && descriptionFor(snapshot, locale, '', t('noDescription'));

  /** Saves the pressed decision, or restores the member when the decision is already set. */
  const choose = (kind: MarkDecisionKind) => {
    if (decision === kind) onRestore(catalogId);
    else onDecide(catalogId, kind);

    onBack();
  };

  return (
    <div className="franchise-member-details">
      <button type="button" className="franchise-member-details__back" autoFocus onClick={onBack}>
        <Icon name={IconName.Back} />
        {t('quickMarkingGroupBack')}
      </button>
      <div className="franchise-member-details__header">
        <FranchisePoster snapshot={snapshot} />
        <div className="franchise-member-details__heading">
          <h3 className="franchise-member-details__title">{member.title}</h3>
          {member.originalTitle && (
            <p className="franchise-member-details__original">{member.originalTitle}</p>
          )}
          <FranchiseMemberFacts member={member} />
          <FranchiseMemberState member={member} onRestore={onRestore} onRetry={onRetry} />
        </div>
      </div>
      {snapshot && <MarkTitleFacts snapshot={snapshot} hideEpisodes />}
      <p className="franchise-member-details__text">{description?.text ?? t('noDescription')}</p>
      {snapshot && description && (
        <DescriptionSource source={descriptionSourceFor(snapshot, description)} />
      )}
      <div className="franchise-member-details__actions">
        <Button
          className="fc-button--primary franchise-member-details__action"
          aria-pressed={entry !== null}
          disabled={memberLocked(member)}
          onClick={() => {
            onToggle(catalogId, entry === null);
            onBack();
          }}
        >
          {t('quickMarkingGroupSeen')}
        </Button>
        {Object.values(MarkDecisionKind).map((kind) => (
          <Button
            key={kind}
            className="franchise-member-details__action"
            aria-pressed={decision === kind}
            disabled={entry !== null || announced}
            onClick={() => choose(kind)}
          >
            {t(MARK_DECISION_LABEL_KEYS[kind])}
          </Button>
        ))}
      </div>
    </div>
  );
}
