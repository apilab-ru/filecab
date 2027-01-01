import type { Category, MarkSubjectKind, Snapshot, Status } from '@filecab/contracts';
import type { ReactNode } from 'react';
import type { MarkItemOutcome } from '../../session';

/** The series count of a group, for example 2 of 4 series. */
export interface MarkCardSeriesCount {
  selected: number;
  total: number;
}

/** One item of the Cards feed, ready to show. */
export interface MarkCardData {
  /** The item key, `title:<catalogId>` or `franchise:<franchise key>`. */
  key: string;
  subjectKind: MarkSubjectKind;
  category: Category;
  /** The snapshot of the title, or of the most popular series of a group. Null when not loaded. */
  snapshot: Snapshot | null;
  /** The release year, or the year of the first released series of a group. */
  year: number | null;
  /** The `franchiseSeriesCount` of a group. Null for a title. */
  seriesCount: MarkCardSeriesCount | null;
  /** The `outcome` of the session engine. */
  outcome: MarkItemOutcome;
  /** True while a write of the item is in progress. */
  pending: boolean;
}

/** The actions of one Cards row. Each gets the item key. */
export interface MarkCardActions {
  onSeen: (key: string) => void;
  /** Seen, then the rating picker of the same title. */
  onRate: (key: string) => void;
  onWantToWatch: (key: string) => void;
  /** Sets a library status of a title. */
  onStatus: (key: string, status: Status) => void;
  onNotSeen: (key: string) => void;
  onUnsure: (key: string) => void;
  /** A second choice of the current decision: the prior state returns for a mark made here. */
  onClear: (key: string) => void;
  /** Opens the title panel of a title. */
  onOpenDetails: (key: string) => void;
  /** Opens the group panel: Choose titles, a full right swipe and a tap on a group card. */
  onOpenGroup: (key: string) => void;
  /** Repeats the failed write of the item. */
  onRetry: (key: string) => void;
}

/** Configures the card of one Cards row. */
export interface MarkCardProps {
  card: MarkCardData;
  /** A tap on the card outside its controls. */
  onOpen: () => void;
  onRetry: () => void;
  /** The overflow menu at the top right. */
  children: ReactNode;
}
