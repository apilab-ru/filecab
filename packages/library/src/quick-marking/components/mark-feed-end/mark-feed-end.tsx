import { Button } from '@filecab/ui';
import { useTranslation } from 'react-i18next';
import type { MarkFeedEndProps } from './model-mark-feed-end';
import './mark-feed-end.scss';

/**
 * Shows the end of the Cards feed: the answered count and the number left unanswered, with Review
 * unanswered and Skip remaining N. Once all items are resolved or failed, it offers Next titles.
 * The session then asks before it leaves failed items unanswered.
 */
export function MarkFeedEnd({
  answered,
  total,
  skippableCount,
  failedCount,
  skippedCount,
  onReview,
  onSkipRemaining,
  onFinish,
}: MarkFeedEndProps) {
  const { t } = useTranslation();
  const left = Math.max(0, total - answered);

  return (
    <section className="mark-feed-end" aria-labelledby="mark-feed-end-title">
      <h2 className="mark-feed-end__title" id="mark-feed-end-title">
        {t('quickMarkingCardsEnd')}
      </h2>
      <p className="mark-feed-end__count">
        {t('quickMarkingCardsAnswered', { answered, total })}
        {left > 0 && ` · ${t('quickMarkingCardsLeft', { count: left })}`}
      </p>
      {skippedCount !== null && (
        <p className="mark-feed-end__skipped" role="status">
          {t('quickMarkingCardsSkipped', { count: skippedCount })}
        </p>
      )}
      {left > 0 && (
        <Button className="mark-feed-end__action fc-button--primary" onClick={onReview}>
          {t('quickMarkingCardsReview')}
        </Button>
      )}
      {left > 0 && skippableCount > 0 && (
        <Button className="mark-feed-end__action" onClick={onSkipRemaining}>
          {t('quickMarkingCardsSkipRemaining', { count: skippableCount })}
        </Button>
      )}
      {left <= failedCount && (
        <Button className="mark-feed-end__action fc-button--primary" onClick={onFinish}>
          {t('quickMarkingCardsNext')}
        </Button>
      )}
    </section>
  );
}
