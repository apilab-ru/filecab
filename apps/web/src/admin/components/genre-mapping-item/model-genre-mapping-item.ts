import type { Genre, GenreMappingReview } from '@filecab/contracts';

/** Supplies one unverified mapping and reports its change. */
export interface GenreMappingItemProps {
  mapping: GenreMappingReview;
  genres: Genre[];
  onChanged: (entriesStale: boolean) => void;
}
