import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

/** The width of the revealed Edit and Delete actions, in CSS pixels. */
const ACTIONS_WIDTH = 152;

/** A move of this many pixels starts a swipe or a vertical scroll. */
const SWIPE_THRESHOLD = 8;

/** A swipe does not start on controls that use horizontal moves or text input. */
const NO_SWIPE_SELECTOR =
  '.progress-control__track, .title-details, .library-card__description, input, textarea, [role="combobox"]';

/** Describes the pointer gesture in progress. */
interface Gesture {
  x: number;
  y: number;
  base: number;
  active: boolean;
}

/**
 * Moves an item to the left with a swipe and keeps it open to show its actions. A tap outside the
 * item or on its content closes the actions.
 */
export function useSwipeActions(enabled: boolean) {
  const root = useRef<HTMLLIElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const offsetRef = useRef(0);
  const moved = useRef(false);
  const [offset, setOffsetState] = useState(0);
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const setOffset = (value: number) => {
    offsetRef.current = value;
    setOffsetState(value);
  };
  const close = () => {
    setOpen(false);
    setOffset(0);
  };

  useEffect(() => {
    if (!open) return;

    const outside = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Node) || !root.current?.contains(event.target)) close();
    };

    document.addEventListener('pointerdown', outside);

    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  return {
    root,
    offset,
    open,
    dragging,
    close,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        const target = event.target instanceof Element ? event.target : null;

        if (!enabled || event.button !== 0 || target?.closest(NO_SWIPE_SELECTOR)) return;

        gesture.current = {
          x: event.clientX,
          y: event.clientY,
          base: open ? -ACTIONS_WIDTH : 0,
          active: false,
        };
        moved.current = false;
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        const current = gesture.current;

        if (!current) return;

        const dx = event.clientX - current.x;
        const dy = event.clientY - current.y;

        if (!current.active) {
          if (Math.abs(dy) > SWIPE_THRESHOLD && Math.abs(dy) >= Math.abs(dx)) {
            gesture.current = null;

            return;
          }

          if (Math.abs(dx) <= SWIPE_THRESHOLD) return;

          current.active = true;
          moved.current = true;
          setDragging(true);
          event.currentTarget.setPointerCapture(event.pointerId);
        }

        setOffset(Math.min(0, Math.max(-ACTIONS_WIDTH, current.base + dx)));
      },
      onPointerUp: () => {
        const current = gesture.current;

        gesture.current = null;

        if (!current?.active) return;

        const next = offsetRef.current < -ACTIONS_WIDTH / 2;

        setDragging(false);
        setOpen(next);
        setOffset(next ? -ACTIONS_WIDTH : 0);
      },
      onPointerCancel: () => {
        gesture.current = null;
        setDragging(false);
        setOffset(open ? -ACTIONS_WIDTH : 0);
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
