import { Button, Icon, IconName } from '@filecab/ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkRatingTitle } from '../mark-rating-title/mark-rating-title';
import { MarkScoreGrid } from '../mark-score-grid/mark-score-grid';
import {
  MarkRatingRunKind,
  ratingRunBack,
  ratingRunSaved,
  ratingRunSkipped,
  type MarkRatingRunProps,
  type MarkRatingRunState,
} from './model-mark-rating-run';
import './mark-rating-run.scss';

/** Maps the kind of a run to its heading. */
const RUN_TITLE_KEYS = {
  [MarkRatingRunKind.Watched]: 'quickMarkingRateWatched',
  [MarkRatingRunKind.Added]: 'quickMarkingRateAdded',
} as const;

/** Shows the titles of a rating run one at a time. One score saves and advances. */
export function MarkRatingRun({
  kind,
  entries,
  onRate,
  onExit,
  onOpenLibrary,
}: MarkRatingRunProps) {
  const { t } = useTranslation();
  // Saved scores remove entries from the caller's list, so the run freezes it.
  const [items] = useState(entries);
  const [state, setState] = useState<MarkRatingRunState>({ index: 0, scores: {} });
  const [saving, setSaving] = useState(false);
  const [failedScore, setFailedScore] = useState<number | null>(null);
  const busy = useRef(false);
  const entry = items[state.index];
  const rating = entry ? (state.scores[entry.entryId] ?? entry.rating) : 0;

  const move = (next: MarkRatingRunState) => {
    setFailedScore(null);
    setState(next);
  };

  const rate = async (score: number) => {
    if (!entry || busy.current) return;

    if (score === rating) {
      move(ratingRunSkipped(state));

      return;
    }

    busy.current = true;
    setSaving(true);
    setFailedScore(null);
    const saved = await onRate(entry.entryId, score).catch(() => false);
    busy.current = false;
    setSaving(false);

    if (saved) move(ratingRunSaved(state, entry.entryId, score));
    else setFailedScore(score);
  };

  const allRated = items.every((item) => (state.scores[item.entryId] ?? item.rating) > 0);

  return (
    <div className="mark-rating-run">
      <header className="mark-rating-run__header">
        <Button className="mark-rating-run__exit" aria-label={t('close')} onClick={onExit}>
          <Icon name={IconName.Close} />
        </Button>
        <h1 className="mark-rating-run__heading">{t(RUN_TITLE_KEYS[kind])}</h1>
        {entry && (
          <span className="mark-rating-run__position" aria-live="polite">
            {t('quickMarkingRatePosition', { position: state.index + 1, total: items.length })}
          </span>
        )}
      </header>
      {entry ? (
        <>
          <progress
            className="mark-rating-run__progress"
            aria-hidden="true"
            value={state.index + 1}
            max={items.length}
          />
          <MarkRatingTitle key={entry.entryId} entry={entry} />
          <MarkScoreGrid
            value={rating}
            label={t('yourRating')}
            disabled={saving}
            onSelect={(score) => void rate(score)}
          />
          {failedScore === null ? (
            <p className="mark-rating-run__hint">{t('quickMarkingRateRunHint')}</p>
          ) : (
            <div className="mark-rating-run__failure" role="alert">
              <span>{t('quickMarkingRateFailed')}</span>
              <Button onClick={() => void rate(failedScore)}>{t('retry')}</Button>
            </div>
          )}
          <div className="mark-rating-run__actions">
            <Button
              className="mark-rating-run__action"
              disabled={saving || state.index === 0}
              onClick={() => move(ratingRunBack(state))}
            >
              <Icon name={IconName.Back} />
              {t('quickMarkingListsBack')}
            </Button>
            <Button
              className="mark-rating-run__action"
              disabled={saving}
              onClick={() => move(ratingRunSkipped(state))}
            >
              {t('quickMarkingRateSkip')}
              <Icon name={IconName.Forward} />
            </Button>
          </div>
        </>
      ) : (
        <div className="mark-rating-run__end" role="status">
          <h2 className="mark-rating-run__end-title">
            {t(allRated ? 'quickMarkingRateNoUnrated' : 'quickMarkingRateRunEnd')}
          </h2>
          <Button className="fc-button--primary mark-rating-run__action" onClick={onOpenLibrary}>
            {t('quickMarkingSummaryOpenLibrary')}
          </Button>
        </div>
      )}
    </div>
  );
}
