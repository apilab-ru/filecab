import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import {
  MarkSwipeAxis,
  MarkSwipeDirection,
  MarkSwipeStage,
  markSwipeAxis,
  markSwipeOffset,
  markSwipeOpenOffset,
  markSwipePhase,
  type MarkSwipePhase,
  type MarkSwipeSides,
} from './mark-swipe';

/** A swipe does not start in an open menu. */
const MARK_SWIPE_IGNORE_SELECTOR = '[role="menu"]';

/** The length of the optional haptic pulse at a commit threshold crossing, in milliseconds. */
const MARK_SWIPE_HAPTIC_MS = 10;

/** Describes the pointer gesture in progress. */
interface MarkSwipeGesture {
  x: number;
  y: number;
  base: number;
  width: number;
  active: boolean;
}

/** Configures the swipe of one row. */
interface MarkSwipeOptions {
  enabled: boolean;
  sides: MarkSwipeSides;
  /** The number of revealed buttons of each side. */
  actionCounts: Record<MarkSwipeDirection, number>;
  /** Commits the primary action of the side. One gesture commits at most one action. */
  onCommit: (direction: MarkSwipeDirection) => void;
  onSwiped?: () => void;
}

/** Gives an optional haptic pulse where the device supports it. */
function pulse() {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(MARK_SWIPE_HAPTIC_MS);
  }
}

/** The phase of a row at rest. */
const MARK_SWIPE_REST_PHASE: MarkSwipePhase = { direction: null, stage: MarkSwipeStage.Closed };

/**
 * Moves a Cards row in both directions with a swipe. A short swipe keeps the actions open, a full
 * swipe commits the primary action on release, and a move back below the threshold cancels the
 * commit. A vertical gesture only scrolls. A cancelled swipe, a tap outside and Escape close the
 * actions.
 */
export function useMarkSwipe({
  enabled,
  sides,
  actionCounts,
  onCommit,
  onSwiped,
}: MarkSwipeOptions) {
  const root = useRef<HTMLLIElement>(null);
  const gesture = useRef<MarkSwipeGesture | null>(null);
  const offsetRef = useRef(0);
  const moved = useRef(false);
  const content = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const widthRef = useRef(0);
  const frame = useRef<number | null>(null);
  const [phase, setPhaseState] = useState(MARK_SWIPE_REST_PHASE);
  const [open, setOpen] = useState<MarkSwipeDirection | null>(null);
  const [dragging, setDragging] = useState(false);

  /** Writes the offset to the DOM, so a move of the pointer does not render the row. */
  const paint = () => {
    const value = offsetRef.current;

    if (frame.current !== null) cancelAnimationFrame(frame.current);

    frame.current = null;

    if (content.current) {
      content.current.style.transform = value ? `translateX(${value}px)` : '';
    }

    if (actions.current) {
      // The style sheet sets the width of the hint.
      const nudging = actions.current.hasAttribute('data-nudge');

      actions.current.style.width = nudging ? '' : `${Math.abs(value)}px`;
    }
  };

  /** Sets the offset. The row renders only when the direction or the stage changes. */
  const setOffset = (value: number) => {
    const next = markSwipePhase(value, widthRef.current);

    offsetRef.current = value;
    setPhaseState((current) =>
      current.direction === next.direction && current.stage === next.stage ? current : next,
    );
  };
  const close = () => {
    setOpen(null);
    setOffset(0);
  };

  // After a render, so that a release animates with the transition of the resting row.
  useLayoutEffect(paint);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  useEffect(() => {
    if (!open) return;

    const outside = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Node) || !root.current?.contains(event.target)) close();
    };

    document.addEventListener('pointerdown', outside);

    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  useEffect(() => {
    if (!enabled) close();
  }, [enabled]);

  return {
    root,
    content,
    actions,
    open,
    dragging,
    phase,
    close,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (!open || event.key !== 'Escape') return;

      event.preventDefault();
      close();
    },
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        const target = event.target instanceof Element ? event.target : null;

        if (!enabled || event.button !== 0 || target?.closest(MARK_SWIPE_IGNORE_SELECTOR)) return;

        const rowWidth = root.current?.getBoundingClientRect().width ?? 0;

        widthRef.current = rowWidth;
        gesture.current = {
          x: event.clientX,
          y: event.clientY,
          base: offsetRef.current,
          width: rowWidth,
          active: false,
        };
        moved.current = false;
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const current = gesture.current;

        if (!current) return;

        const dx = event.clientX - current.x;

        if (!current.active) {
          const axis = markSwipeAxis(dx, event.clientY - current.y);

          if (axis === null) return;

          if (axis === MarkSwipeAxis.Vertical) {
            gesture.current = null;

            return;
          }

          current.active = true;
          moved.current = true;
          setDragging(true);
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }

        const before = markSwipePhase(offsetRef.current, current.width).stage;
        const next = markSwipeOffset(current.base + dx, current.width, sides);
        const after = markSwipePhase(next, current.width).stage;

        // One pulse for each crossing of the commit threshold, in either direction.
        if ((before === MarkSwipeStage.Commit) !== (after === MarkSwipeStage.Commit)) pulse();

        setOffset(next);
        frame.current ??= requestAnimationFrame(paint);
      },
      onPointerUp: () => {
        const current = gesture.current;

        gesture.current = null;

        if (!current?.active) return;

        const { direction, stage } = markSwipePhase(offsetRef.current, current.width);

        setDragging(false);

        if (!direction || stage === MarkSwipeStage.Closed) {
          close();

          return;
        }

        onSwiped?.();

        if (stage === MarkSwipeStage.Commit) {
          close();
          onCommit(direction);

          return;
        }

        setOpen(direction);
        setOffset(markSwipeOpenOffset(direction, actionCounts[direction], current.width));
      },
      onPointerCancel: () => {
        gesture.current = null;
        setDragging(false);
        close();
      },
      // A swipe is not a click. A tap on open content closes the actions.
      onClickCapture: (event: MouseEvent<HTMLElement>) => {
        if (!moved.current && !open) return;

        event.preventDefault();
        event.stopPropagation();

        if (moved.current) {
          moved.current = false;

          return;
        }

        close();
      },
    },
  };
}
