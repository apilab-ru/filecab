import { MarkDecisionKind, Status } from '@filecab/contracts';
import type { MarkGridItem } from '../../models/mark-grid-item';

/** Names the look of a tile. */
export enum MarkTileState {
  Unanswered = 'unanswered',
  Seen = 'seen',
  /** An entry with another status, for example Planned. */
  Listed = 'listed',
  /** A franchise with some entries. */
  Partial = 'partial',
  NotSeen = 'not-seen',
  Unsure = 'unsure',
  Failed = 'failed',
}

/** Names what a tap on the poster does. */
export enum MarkTileTap {
  Mark = 'mark',
  Clear = 'clear',
  Open = 'open',
  Retry = 'retry',
  None = 'none',
}

/** The statuses that show the Seen check. */
export const MARK_SEEN_STATUSES: ReadonlySet<Status | null> = new Set([
  Status.Complete,
  Status.Process,
]);

/** Maps a private decision to the look of its tile. */
export const MARK_TILE_STATE_BY_DECISION: Readonly<Record<MarkDecisionKind, MarkTileState>> = {
  [MarkDecisionKind.Skipped]: MarkTileState.NotSeen,
  [MarkDecisionKind.Unsure]: MarkTileState.Unsure,
};

/** Configures one poster tile. */
export interface MarkPosterTileProps {
  item: MarkGridItem;
  /** Marks a standalone title as Seen. */
  onMark: (key: string) => void;
  /** Restores the state before a mark made here. */
  onClear: (key: string) => void;
  /** Opens the title panel, or the group panel of a franchise. */
  onOpen: (key: string) => void;
  onRetry: (key: string) => void;
  onWantToWatch: (key: string) => void;
  /** Sets a library status of a standalone title. */
  onStatus: (key: string, status: Status) => void;
  onNotSeen: (key: string) => void;
  onDontRemember: (key: string) => void;
}

/** Returns the look of a tile. A failed save wins, then an entry, then a private decision. */
export function markTileState({ group, catalogId, outcome }: MarkGridItem): MarkTileState {
  if (outcome.failed) return MarkTileState.Failed;

  if (group && Object.keys(outcome.statuses).length > 0) return MarkTileState.Partial;

  if (!group && catalogId in outcome.statuses) {
    return MARK_SEEN_STATUSES.has(outcome.statuses[catalogId] ?? null)
      ? MarkTileState.Seen
      : MarkTileState.Listed;
  }

  return outcome.decision
    ? MARK_TILE_STATE_BY_DECISION[outcome.decision]
    : MarkTileState.Unanswered;
}

/** Returns what a tap does. An entry from elsewhere is protected, so a tap opens its details. */
export function markTileTap(item: MarkGridItem): MarkTileTap {
  if (item.pending) return MarkTileTap.None;

  if (item.outcome.failed) return MarkTileTap.Retry;

  if (item.outcome.decision === MarkDecisionKind.Skipped)
    return item.markedHere ? MarkTileTap.Clear : MarkTileTap.Open;

  if (item.group) return MarkTileTap.Open;

  if (!(item.catalogId in item.outcome.statuses)) return MarkTileTap.Mark;

  return item.markedHere ? MarkTileTap.Clear : MarkTileTap.Open;
}
