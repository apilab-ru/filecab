import { useTranslation } from 'react-i18next';
import { Button } from '@filecab/ui';
import type { MarkProgressBarProps } from './model-mark-progress-bar';
import './mark-progress-bar.scss';

/** Shows the answered count, the library additions and the persistent Undo button. */
export function MarkProgressBar({ answered, total, added, canUndo, onUndo }: MarkProgressBarProps) {
  const { t } = useTranslation();
  const text = t('quickMarkingGridAnswered', { answered, total });

  return (
    <div className="mark-progress-bar">
      <span className="mark-progress-bar__answered" aria-live="polite">
        {text}
      </span>
      <progress
        className="mark-progress-bar__track"
        aria-label={text}
        value={answered}
        max={Math.max(total, 1)}
      />
      <span className="mark-progress-bar__added">
        {t('quickMarkingGridAdded', { count: added })}
      </span>
      <Button className="mark-progress-bar__undo" disabled={!canUndo} onClick={onUndo}>
        {t('Undo')}
      </Button>
    </div>
  );
}
