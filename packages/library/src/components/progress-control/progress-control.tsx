import { useEffect, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { END_SNAP_PX, SAVED_HINT_MS, type ProgressControlProps } from './model-progress-control';
import './progress-control.scss';

/** Converts a pointer position on the progress bar to the episode at that position. */
function progressAt(event: PointerEvent<HTMLElement>, total: number): number {
  const box = event.currentTarget.getBoundingClientRect();

  if (event.clientX >= box.right - Math.min(END_SNAP_PX, box.width / 4)) return total;

  const ratio = box.width > 0 ? (event.clientX - box.left) / box.width : 0;

  return Math.round(Math.min(1, Math.max(0, ratio)) * total);
}

/**
 * Shows episode progress with − and +, a number field, the total and a progress bar. A click on
 * the bar sets the progress to the episode at the click position. Unknown progress shows an empty
 * field without the bar, and + starts from the first episode.
 */
export function ProgressControl({
  value,
  total,
  disabled = false,
  onChange,
  live = false,
  compact = false,
  describedBy,
  className = '',
  savedHint = false,
}: ProgressControlProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  // Unknown progress keeps the field empty.
  const current = value === null ? '' : String(value);
  const [text, setText] = useState(current);
  // The episode under the pointer while the owner drags the bar. The value is reported on release.
  const [dragged, setDragged] = useState<number | null>(null);
  // The episode of the last drag, until the saved hint ends.
  const [released, setReleased] = useState<number | null>(null);
  const number = new Intl.NumberFormat(locale);
  const known = total !== null && total > 0;
  const shown = dragged ?? value ?? 0;
  const filled = known ? Math.min(100, (shown / total) * 100) : 0;

  useEffect(() => setText(current), [current]);

  // Unknown progress removes the bar, so a drag on it gets no release or cancel event.
  useEffect(() => {
    if (value === null) setDragged(null);
  }, [value]);

  useEffect(() => {
    if (released === null) return;

    const timer = setTimeout(() => setReleased(null), SAVED_HINT_MS);

    return () => clearTimeout(timer);
  }, [released, value]);

  const saved = savedHint && released !== null && released === value;
  const tooltip = dragged ?? (saved ? value : null);

  const report = (next: number) => {
    if (!Number.isSafeInteger(next) || next < 0) {
      setText(current);

      return;
    }

    if (next !== value) onChange(next);
  };

  return (
    <div className={`progress-control${compact ? ' progress-control--compact' : ''} ${className}`}>
      <div className="progress-control__row">
        {!compact && (
          <Button
            type="button"
            className="progress-control__step"
            aria-label={t('progressDecrease')}
            disabled={disabled || value === null || value <= 0}
            onClick={() => report((value ?? 0) - 1)}
          >
            <Icon name={IconName.Minus} />
          </Button>
        )}
        <input
          className="progress-control__count"
          aria-label={t('Progress')}
          aria-describedby={describedBy}
          inputMode="numeric"
          value={dragged === null ? text : String(dragged)}
          disabled={disabled}
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, '');

            setText(digits);

            if (live && digits !== '') report(Number(digits));
          }}
          onBlur={() => report(text === '' ? NaN : Number(text))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !live) {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
        />
        <span className="progress-control__total">
          / {total === null ? '?' : number.format(total)}
        </span>
        {!compact && (
          <Button
            type="button"
            className="progress-control__step progress-control__step--add"
            aria-label={t('progressIncrease')}
            disabled={disabled}
            onClick={() => report((value ?? 0) + 1)}
          >
            <Icon name={IconName.Plus} />
          </Button>
        )}
      </div>
      {!compact && value !== null && (
        // − and + and the number field give the same control to keyboard and screen reader users.
        <div
          className="progress-control__track"
          aria-hidden="true"
          data-clickable={known && !disabled ? '' : undefined}
          onPointerDown={(event) => {
            if (!known || disabled || event.button !== 0) return;

            event.preventDefault();
            // Capture keeps the drag when the pointer leaves the bar, so a move past its end
            // reaches the total.
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragged(progressAt(event, total));
          }}
          onPointerMove={(event) => {
            if (dragged !== null && known) setDragged(progressAt(event, total));
          }}
          onPointerUp={(event) => {
            if (dragged === null || !known) return;

            const next = progressAt(event, total);

            setDragged(null);
            setReleased(next);
            report(next);
          }}
          onPointerCancel={() => setDragged(null)}
        >
          <div className="progress-control__fill" style={{ width: `${filled}%` }} />
          {tooltip !== null && known && (
            <span className="progress-control__tooltip" style={{ left: `${filled}%` }}>
              {t('episodeOf', { episode: number.format(tooltip), total: number.format(total) })}
              {saved && dragged === null ? ` · ${t('progressSaved')}` : ''}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
