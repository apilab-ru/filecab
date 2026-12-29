import type { Snapshot } from '@filecab/contracts';
import type { MarkItemOutcome } from '../session/models/mark-session-state';

/** The series count of an anime franchise, for example 2 of 4 series. */
export interface MarkSeriesCount {
  selected: number;
  total: number;
}

/** Holds the plain data of one Grid tile. The screen builds it from the session. */
export interface MarkGridItem {
  /** The session item key. */
  key: string;
  /** The catalog ID of the title, or of the series that represents a franchise. */
  catalogId: string;
  /** The snapshot of `catalogId`, or undefined while it is not loaded. */
  snapshot: Snapshot | undefined;
  title: string;
  year: number | null;
  /** True for an anime franchise. A tap opens the group panel. */
  group: boolean;
  series: MarkSeriesCount | null;
  outcome: MarkItemOutcome;
  /** True when this session added the entry of `catalogId`, so a tap again removes it. */
  markedHere: boolean;
  /** True while an action of the item waits or runs. */
  pending: boolean;
}
