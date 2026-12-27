import type { Genre } from '@filecab/contracts';

/** Supplies the genre picker of a review row. */
export interface GenreMapControlProps {
  genres: Genre[];
  disabled: boolean;
  onMap: (genreKey: string) => void;
}
