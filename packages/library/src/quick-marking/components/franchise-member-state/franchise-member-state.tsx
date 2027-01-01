import { ReleaseState } from '@filecab/contracts';
import { useTranslation } from 'react-i18next';
import { MARK_DECISION_LABEL_KEYS } from '../../models/mark-labels';
import type { FranchiseMemberStateProps } from './model-franchise-member-state';
import './franchise-member-state.scss';

/** Shows the release, library, decision and failure state of a member. */
export function FranchiseMemberState({ member, onRestore, onRetry }: FranchiseMemberStateProps) {
  const { t } = useTranslation();
  const { catalogId, title, entry, decision, failed, releaseState } = member;

  return (
    <span className="franchise-member-state">
      {releaseState === ReleaseState.Airing && (
        <span className="franchise-member-state__badge">{t('quickMarkingGroupOnAir')}</span>
      )}
      {releaseState === ReleaseState.Announced && (
        <span className="franchise-member-state__badge">{t('quickMarkingGroupNotReleased')}</span>
      )}
      {entry && (
        <span className="franchise-member-state__badge" data-state="library">
          {entry.status ? t(entry.status) : t('No status')}
        </span>
      )}
      {/* The live region is always present, so a screen reader announces a new decision. */}
      <span className="franchise-member-state__decision" aria-live="polite">
        {decision && (
          <span className="franchise-member-state__badge">
            {t(MARK_DECISION_LABEL_KEYS[decision])}
          </span>
        )}
      </span>
      {decision && (
        <button
          type="button"
          className="franchise-member-state__action"
          aria-label={t('quickMarkingGroupRestoreTitle', { title })}
          onClick={() => onRestore(catalogId)}
        >
          {t('quickMarkingGroupRestore')}
        </button>
      )}
      {failed && (
        <>
          <span className="franchise-member-state__badge" data-state="failed" role="alert">
            {t('quickMarkingGroupNotSaved')}
          </span>
          <button
            type="button"
            className="franchise-member-state__action"
            onClick={() => onRetry(catalogId)}
          >
            {t('retry')}
          </button>
        </>
      )}
    </span>
  );
}
