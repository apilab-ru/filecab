import { RatingScores } from '../../../components/rating-scores/rating-scores';
import type { MarkScoreGridProps } from './model-mark-score-grid';
import './mark-score-grid.scss';

/** Shows one button for each score from 1 to 10 in two rows. */
export function MarkScoreGrid({ value, label, disabled, onSelect }: MarkScoreGridProps) {
  return (
    <RatingScores
      className="mark-score-grid"
      scoreClassName="mark-score-grid__score"
      label={label}
      value={value}
      disabled={disabled}
      onSelect={onSelect}
    />
  );
}
