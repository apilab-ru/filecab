import { useTranslation } from 'react-i18next';
import { MARK_DECISION_LABEL_KEYS } from '../../models/mark-labels';
import { MarkCardBadgeKind, type MarkCardBadgeProps } from './model-mark-card-badge';

/**
 * Shows the decision of a Cards item at the top left of the poster, with the status badge of the
 * library card.
 */
export function MarkCardBadge({ badge }: MarkCardBadgeProps) {
  const { t } = useTranslation();

  if (badge.kind === MarkCardBadgeKind.Status) {
    return (
      <span className={`library-card__status-text library-card__status-text--${badge.status}`}>
        {t(badge.status)}
      </span>
    );
  }

  if (badge.kind === MarkCardBadgeKind.InLibrary) {
    return <span className="library-card__status-text">{t('quickMarkingCardsInLibrary')}</span>;
  }

  return (
    <span className="library-card__status-text">{t(MARK_DECISION_LABEL_KEYS[badge.decision])}</span>
  );
}
