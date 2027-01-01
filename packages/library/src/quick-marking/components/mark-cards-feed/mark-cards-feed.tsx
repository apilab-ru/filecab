import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkCardRow } from '../mark-card-row/mark-card-row';
import { MarkFeedEnd } from '../mark-feed-end/mark-feed-end';
import { MarkSwipeHint } from '../mark-swipe-hint/mark-swipe-hint';
import { MARK_SWIPE_ROW_FOCUS_SELECTOR } from '../mark-swipe-row/mark-swipe-row';
import type { MarkCardsAnchor, MarkCardsFeedProps } from './model-mark-cards-feed';
import { useStableMarkCardActions } from './use-stable-mark-card-actions';
import './mark-cards-feed.scss';

/** The feed shows this many more rows each time its end comes into view. */
const MARK_CARDS_PAGE_SIZE = 10;

/**
 * Shows the Cards feed: the hint, the rows of the frozen session, loaded progressively, and the
 * review at the end. Scrolling never decides. Review jumps to the first unanswered row.
 */
export function MarkCardsFeed({
  items,
  cardOf,
  hint,
  onDismissHint,
  anchor,
  answered,
  total,
  skippableCount,
  failedCount,
  skippedCount,
  onSkipRemaining,
  onFinish,
  ...actions
}: MarkCardsFeedProps) {
  const { t } = useTranslation();
  const stableActions = useStableMarkCardActions(actions);
  const [visible, setVisible] = useState(MARK_CARDS_PAGE_SIZE);
  const [target, setTarget] = useState<MarkCardsAnchor | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const shown = items.slice(0, visible).map(cardOf);
  const nudgeKey = hint
    ? (shown.find((row) => !row.outcome.resolved && !row.pending)?.key ?? null)
    : null;

  /** Shows the rows up to the anchor and remembers it until its row renders. */
  function reveal(next: MarkCardsAnchor) {
    const index = items.findIndex((item) => item.key === next.key);

    if (index < 0) return;

    setVisible((count) => Math.max(count, index + MARK_CARDS_PAGE_SIZE));
    setTarget(next);
  }

  useEffect(() => {
    if (anchor) reveal(anchor);
  }, [anchor]);

  useEffect(() => {
    if (!target) return;

    const row = Array.from(list.current?.children ?? []).find(
      (element) => element instanceof HTMLElement && element.dataset.key === target.key,
    );

    if (!(row instanceof HTMLElement)) return;

    row.scrollIntoView({ block: 'center' });

    if (target.focus) {
      row.querySelector<HTMLElement>(MARK_SWIPE_ROW_FOCUS_SELECTOR)?.focus({ preventScroll: true });
    }

    setTarget(null);
  }, [target, visible]);

  useEffect(() => {
    const element = sentinel.current;

    if (!element || visible >= items.length || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible((count) => count + MARK_CARDS_PAGE_SIZE);
        }
      },
      { rootMargin: '400px 0px' },
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, [visible, items.length]);

  return (
    <div className="mark-cards-feed">
      {hint && <MarkSwipeHint onDismiss={onDismissHint} />}
      <ul ref={list} className="mark-cards-feed__rows" aria-label={t('quickMarkingCardsFeed')}>
        {shown.map((card) => (
          <MarkCardRow
            key={card.key}
            card={card}
            actions={stableActions}
            nudge={card.key === nudgeKey}
            onSwiped={hint ? onDismissHint : undefined}
          />
        ))}
      </ul>
      {visible < items.length ? (
        <div ref={sentinel} className="mark-cards-feed__more" role="status">
          {t('loadingMoreTitles')}
        </div>
      ) : (
        <MarkFeedEnd
          answered={answered}
          total={total}
          skippableCount={skippableCount}
          failedCount={failedCount}
          skippedCount={skippedCount}
          onReview={() => {
            const first = items.find((item) => !cardOf(item).outcome.resolved);

            if (first) reveal({ key: first.key, focus: true });
          }}
          onSkipRemaining={onSkipRemaining}
          onFinish={onFinish}
        />
      )}
    </div>
  );
}
