import type { Genre } from '@filecab/contracts';

/** Supplies the genre picker of a review row. */
export interface GenreMapControlProps {
  genres: Genre[];
  currentGenreId: string | null;
  /** The key to preselect when the row has no current genre. */
  suggestedKey?: string;
  disabled: boolean;
  onMap: (genreKey: string) => void;
}
