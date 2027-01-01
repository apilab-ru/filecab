import { Button, ConfirmDialog } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import { MarkScoreGrid } from '../mark-score-grid/mark-score-grid';
import type { MarkRateAfterSeenProps } from './model-mark-rate-after-seen';
import './mark-rate-after-seen.scss';

/** Offers a score for a title that is already marked. Closing keeps only the mark. */
export function MarkRateAfterSeen({
  title,
  rating,
  watching = false,
  onClose,
  onRate,
}: MarkRateAfterSeenProps) {
  const { t } = useTranslation();
  const rate = (score: number) => {
    if (score !== rating) onRate(score);

    onClose();
  };

  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      className="mark-rate-after-seen"
      focusPopup
      title={`${t('yourRating')} · ${title}`}
      headerActions={
        <Button
          className="mark-rate-after-seen__clear"
          disabled={rating === 0}
          onClick={() => rate(0)}
        >
          {t('clearRating')}
        </Button>
      }
    >
      <div className="mark-rate-after-seen__body">
        <MarkScoreGrid value={rating} label={t('yourRating')} onSelect={rate} />
        <p className="mark-rate-after-seen__hint">
          {t(watching ? 'quickMarkingRateHintWatching' : 'quickMarkingRateHintSeen')}
        </p>
      </div>
    </ConfirmDialog>
  );
}
