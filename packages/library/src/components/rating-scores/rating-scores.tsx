import { SCORES } from '../rating-scale/model-rating-scale';
import type { RatingScoresProps } from './model-rating-scores';

/** Shows one button for each score from 1 to 10. */
export function RatingScores({
  value,
  label,
  className,
  scoreClassName,
  disabled,
  pressedTitle,
  onSelect,
}: RatingScoresProps) {
  return (
    <div className={className} role="group" aria-label={label}>
      {SCORES.map((score) => (
        <button
          key={score}
          type="button"
          className={scoreClassName}
          aria-pressed={value === score}
          title={value === score ? pressedTitle : undefined}
          disabled={disabled}
          onClick={() => onSelect(score)}
        >
          {score}
        </button>
      ))}
    </div>
  );
}
