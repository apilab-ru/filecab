import { useRef, type PointerEvent } from 'react';

/** A downward drag of this length closes the sheet. */
const CLOSE_DISTANCE_PX = 80;

/** Calls `onClose` after a downward touch drag. */
export function useSwipeDown(onClose: () => void) {
  const start = useRef<number | null>(null);

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse') return;

      start.current = event.clientY;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerUp: (event: PointerEvent) => {
      if (start.current !== null && event.clientY - start.current >= CLOSE_DISTANCE_PX) onClose();

      start.current = null;
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}
