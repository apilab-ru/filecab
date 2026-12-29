/** Shows the score buttons of the rate picker and the rating run. 0 is no rating. */
export interface MarkScoreGridProps {
  value: number;
  /** The accessible name of the button group. */
  label: string;
  disabled?: boolean;
  onSelect: (score: number) => void;
}
