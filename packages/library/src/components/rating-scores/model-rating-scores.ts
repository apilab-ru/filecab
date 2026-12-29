/** Configures the buttons of the scores. The caller supplies the styles. 0 is no rating. */
export interface RatingScoresProps {
  value: number;
  /** The accessible name of the button group. */
  label: string;
  className: string;
  scoreClassName: string;
  disabled?: boolean;
  /** The tooltip of the pressed score. */
  pressedTitle?: string;
  onSelect: (score: number) => void;
}
