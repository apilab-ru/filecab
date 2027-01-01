import { Icon } from '@filecab/ui';
import { MarkSwipeDirection } from './mark-swipe';
import type { MarkSwipeAction, MarkSwipeRowProps, MarkSwipeSide } from './model-mark-swipe-row';
import { useMarkSwipe } from './use-mark-swipe';
import './mark-swipe-row.scss';

/** The element of a row that keeps the focus after an action of the row. */
export const MARK_SWIPE_ROW_FOCUS_SELECTOR = '[data-row-focus]';

/** Lists the revealed buttons of a side from the outer edge, so the primary action is outermost. */
function sideActions(side: MarkSwipeSide): MarkSwipeAction[] {
  return side.secondary ? [side.primary, side.secondary] : [side.primary];
}

/**
 * Shows one Cards row that moves in both directions with a swipe and reveals its actions behind
 * the card. The open buttons are the tap and keyboard equivalents of the swipe. After an action,
 * the focus stays on the row.
 */
export function MarkSwipeRow({
  itemKey,
  enabled,
  right,
  left,
  nudge,
  onSwiped,
  children,
}: MarkSwipeRowProps) {
  const sides = { [MarkSwipeDirection.Right]: right, [MarkSwipeDirection.Left]: left };
  const swipe = useMarkSwipe({
    enabled,
    sides: { right: true, left: true },
    actionCounts: {
      [MarkSwipeDirection.Right]: sideActions(right).length,
      [MarkSwipeDirection.Left]: sideActions(left).length,
    },
    onCommit: (direction) => run(sides[direction].primary),
    onSwiped,
  });
  const nudging = nudge && enabled && swipe.phase.direction === null;
  const direction = nudging ? MarkSwipeDirection.Right : swipe.phase.direction;

  /** Runs an action and keeps the focus on this row. */
  function run(action: MarkSwipeAction) {
    swipe.close();
    action.onSelect();
    swipe.root.current?.querySelector<HTMLElement>(MARK_SWIPE_ROW_FOCUS_SELECTOR)?.focus();
  }

  return (
    <li
      ref={swipe.root}
      className="mark-swipe-row"
      data-key={itemKey}
      data-swiped={swipe.open ?? undefined}
      onKeyDown={swipe.onKeyDown}
    >
      {/* The actions render only while the card moves, so no color shows at its corners. */}
      {direction && (
        <div
          ref={swipe.actions}
          className="mark-swipe-row__actions"
          data-side={direction}
          data-stage={nudging ? undefined : swipe.phase.stage}
          data-nudge={nudging ? '' : undefined}
          aria-hidden={swipe.open !== direction}
        >
          {sideActions(sides[direction]).map((action, index) => (
            <button
              key={action.tone}
              type="button"
              className="mark-swipe-row__action"
              data-tone={action.tone}
              data-primary={index === 0 ? '' : undefined}
              aria-label={action.name}
              tabIndex={swipe.open === direction ? 0 : -1}
              onClick={() => run(action)}
            >
              <Icon name={action.icon} />
              <span className="mark-swipe-row__label">{action.label}</span>
            </button>
          ))}
        </div>
      )}
      <div
        ref={swipe.content}
        className="mark-swipe-row__content"
        data-dragging={swipe.dragging ? '' : undefined}
        data-nudge={nudging ? '' : undefined}
        {...swipe.handlers}
      >
        {children}
      </div>
    </li>
  );
}
