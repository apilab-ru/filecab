import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { RatingScores } from '../rating-scores/rating-scores';
import type { RatingScaleProps } from './model-rating-scale';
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
      <RatingScores
        className="rating-scale__scores"
        scoreClassName="rating-scale__score"
        label={t('Rating')}
        value={value}
        disabled={disabled}
        pressedTitle={t('clearRating')}
        onSelect={(score) => onChange(value === score ? 0 : score)}
      />
    </div>
  );
}
