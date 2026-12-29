/** A swipe of this share of the row width reveals the actions. A prototype value. */
export const MARK_SWIPE_REVEAL_SHARE = 0.15;

/** A release at or beyond this share of the row width commits the primary action. */
export const MARK_SWIPE_COMMIT_SHARE = 0.5;

/** A move of this many CSS pixels locks the gesture to its dominant direction. */
export const MARK_SWIPE_LOCK_PX = 8;

/** The width of one revealed action button, in CSS pixels. */
export const MARK_SWIPE_ACTION_WIDTH_PX = 75;

/** Names the direction of a horizontal swipe. A right swipe moves the card to the right. */
export enum MarkSwipeDirection {
  Right = 'right',
  Left = 'left',
}

/** Names the stage of a swipe at its current offset. */
export enum MarkSwipeStage {
  /** Below the reveal threshold. A release closes the actions. */
  Closed = 'closed',
  /** A release keeps the actions open. */
  Reveal = 'reveal',
  /** A release commits the primary action. */
  Commit = 'commit',
}

/** Names the axis that a gesture locks to. */
export enum MarkSwipeAxis {
  Horizontal = 'horizontal',
  /** A vertical gesture only scrolls. */
  Vertical = 'vertical',
}

/** Tells the direction and the stage of a swipe offset. */
export interface MarkSwipePhase {
  /** Null when the card is at rest. */
  direction: MarkSwipeDirection | null;
  stage: MarkSwipeStage;
}

/** Tells which directions have actions. */
export interface MarkSwipeSides {
  right: boolean;
  left: boolean;
}

/**
 * Returns the axis of a gesture after its initial movement, or null while the movement is below
 * the lock distance. A tie goes to the vertical axis, so a diagonal move scrolls.
 */
export function markSwipeAxis(dx: number, dy: number): MarkSwipeAxis | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) <= MARK_SWIPE_LOCK_PX) return null;

  return Math.abs(dx) > Math.abs(dy) ? MarkSwipeAxis.Horizontal : MarkSwipeAxis.Vertical;
}

/**
 * Returns the phase of a swipe offset in a row of the given width. The phase follows the current
 * offset only, so a move back below a threshold cancels the commit or the reveal.
 */
export function markSwipePhase(offset: number, width: number): MarkSwipePhase {
  if (offset === 0 || width <= 0) return { direction: null, stage: MarkSwipeStage.Closed };

  const direction = offset > 0 ? MarkSwipeDirection.Right : MarkSwipeDirection.Left;
  const share = Math.abs(offset) / width;

  if (share >= MARK_SWIPE_COMMIT_SHARE) return { direction, stage: MarkSwipeStage.Commit };

  if (share >= MARK_SWIPE_REVEAL_SHARE) return { direction, stage: MarkSwipeStage.Reveal };

  return { direction, stage: MarkSwipeStage.Closed };
}

/**
 * Limits a raw offset to the row width and to the directions that have actions. A direction
 * without actions keeps the card at rest.
 */
export function markSwipeOffset(raw: number, width: number, sides: MarkSwipeSides): number {
  const max = sides.right ? width : 0;
  const min = sides.left ? -width : 0;

  return Math.min(max, Math.max(min, raw));
}

/** The open actions never reach the commit threshold, so a small move from open does not commit. */
const MARK_SWIPE_OPEN_MAX_SHARE = 0.45;

/**
 * Returns the rest offset of open actions, with the sign of the side: the width of their buttons,
 * at most 45 % of the row. A single action, for example Choose titles, uses the width of two.
 */
export function markSwipeOpenOffset(
  direction: MarkSwipeDirection,
  actionCount: number,
  width: number,
): number {
  const open = Math.min(
    Math.max(2, actionCount) * MARK_SWIPE_ACTION_WIDTH_PX,
    width * MARK_SWIPE_OPEN_MAX_SHARE,
  );

  return direction === MarkSwipeDirection.Right ? open : -open;
}
