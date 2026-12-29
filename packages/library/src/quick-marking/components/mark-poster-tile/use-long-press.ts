import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

/** A press of this length opens the details. */
const LONG_PRESS_MS = 500;

/** A pointer that moves further than this scrolls, so it is not a press. */
const MOVE_TOLERANCE_PX = 10;

/** Separates a tap from a long press. The click after a long press does nothing. */
export function useLongPress(onLongPress: () => void, onTap: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const pressed = useRef(false);
  const cancel = () => clearTimeout(timer.current);

  useEffect(() => cancel, []);

  return {
    onPointerDown: (event: PointerEvent) => {
      pressed.current = false;
      cancel();

      if (event.button !== 0) return;

      start.current = { x: event.clientX, y: event.clientY };
      timer.current = setTimeout(() => {
        pressed.current = true;
        onLongPress();
      }, LONG_PRESS_MS);
    },
    onPointerMove: (event: PointerEvent) => {
      const moved = Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y);

      if (moved > MOVE_TOLERANCE_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
    onClick: (event: MouseEvent) => {
      // A keyboard click has no detail and is never the end of a long press.
      if (pressed.current && event.detail > 0) return;

      onTap();
    },
  };
}
