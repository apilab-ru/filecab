import type { Genre } from '@filecab/contracts';

/** Supplies the searchable genre list and its selected key. */
export interface GenreComboboxProps {
  genres: Genre[];
  value: string | null;
  label: string;
  onChange: (genreKey: string) => void;
}
