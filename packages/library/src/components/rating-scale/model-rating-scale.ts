/** Selects the rating of an editor draft. 0 is no rating. */
export interface RatingScaleProps {
  value: number;
  disabled?: boolean;
  onChange: (rating: number) => void;
}

/** The scores in display order. */
export const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
