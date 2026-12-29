import type { Snapshot } from '@filecab/contracts';

/** The series count of a group, from `franchiseSeriesCount`. */
export interface FranchiseSeriesCount {
  selected: number;
  total: number;
}

/** Supplies the artwork, the name and the counts of the group. */
export interface FranchiseGroupHeaderProps {
  title: string;
  snapshot: Snapshot | null;
  seriesCount: FranchiseSeriesCount;
  titleCount: number;
  onClose: () => void;
}
