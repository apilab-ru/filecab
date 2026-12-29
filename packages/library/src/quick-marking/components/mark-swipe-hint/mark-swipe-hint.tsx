import { Icon, IconName } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import type { MarkSwipeHintProps } from './model-mark-swipe-hint';
import './mark-swipe-hint.scss';

/** Shows the inline swipe hint of the Cards feed with a Close button. It never blocks the feed. */
export function MarkSwipeHint({ onDismiss }: MarkSwipeHintProps) {
  const { t } = useTranslation();

  return (
    <div className="mark-swipe-hint" role="note">
      <Icon name={IconName.Forward} />
      <p className="mark-swipe-hint__text">{t('quickMarkingCardsHint')}</p>
      <button
        type="button"
        className="mark-swipe-hint__close"
        aria-label={t('quickMarkingCardsHintDismiss')}
        onClick={onDismiss}
      >
        <Icon name={IconName.Close} />
      </button>
    </div>
  );
}
