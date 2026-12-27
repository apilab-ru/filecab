import type { Genre, GenreLabels } from '@filecab/contracts';

/** Supplies the provider genre of a review row and its current internal genre. */
export interface GenreSummaryProps {
  provider: string;
  externalId: string;
  labels: GenreLabels;
  genreId: string | null;
  genres: Genre[];
}
