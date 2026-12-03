import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { SCORES, type RatingScaleProps } from './model-rating-scale';
import './rating-scale.scss';

/**
 * Shows the Rating label, the current score and one button for each score. A click on the pressed
 * score clears the rating.
 */
export function RatingScale({ value, disabled, onChange }: RatingScaleProps) {
  const { t } = useTranslation();

  return (
    <div className="rating-scale">
      <div className="rating-scale__header">
        <span className="rating-scale__label">{t('Rating')}</span>
        <span className="rating-scale__value" aria-live="polite">
          <span
            className={`rating-scale__star${value > 0 ? ' rating-scale__star--rated' : ''}`}
            aria-hidden="true"
          >
            <Icon name={value > 0 ? IconName.Star : IconName.StarOutline} />
          </span>
          {value > 0 ? `${value} / 10` : t('unrated')}
        </span>
      </div>
      <div className="rating-scale__scores" role="group" aria-label={t('Rating')}>
        {SCORES.map((score) => (
          <button
            key={score}
            type="button"
            className="rating-scale__score"
            aria-pressed={value === score}
            title={value === score ? t('clearRating') : undefined}
            disabled={disabled}
            onClick={() => onChange(value === score ? 0 : score)}
          >
            {score}
          </button>
        ))}
      </div>
    </div>
  );
}
