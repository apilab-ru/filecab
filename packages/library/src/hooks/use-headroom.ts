import { useEffect, useState, type RefObject } from 'react';

/** A scroll of this many pixels in one direction hides or shows the header. */
const HEADROOM_TOLERANCE = 8;

/**
 * Hides a sticky header while the owner scrolls down and shows it again on a scroll up (the
 * Headroom pattern). The header stays visible near the top of the list and while focus is in it.
 */
export function useHeadroom(
  enabled: boolean,
  container: RefObject<HTMLElement | null>,
  header: RefObject<HTMLElement | null>,
): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const scroller = container.current;
    const element = header.current;

    if (!enabled || !scroller || !element) {
      setHidden(false);

      return;
    }

    let last = scroller.scrollTop;
    // The scroll position where the current direction started.
    let anchor = last;
    let down = false;
    const onScroll = () => {
      const top = scroller.scrollTop;

      if (top !== last && top > last !== down) {
        down = top > last;
        anchor = last;
      }

      last = top;

      if (top <= element.offsetHeight || element.contains(document.activeElement)) {
        setHidden(false);

        return;
      }

      if (top - anchor > HEADROOM_TOLERANCE) setHidden(true);

      if (anchor - top > HEADROOM_TOLERANCE) setHidden(false);
    };
    const onFocus = () => setHidden(false);

    scroller.addEventListener('scroll', onScroll, { passive: true });
    element.addEventListener('focusin', onFocus);

    return () => {
      scroller.removeEventListener('scroll', onScroll);
      element.removeEventListener('focusin', onFocus);
    };
  }, [enabled, container, header]);

  return hidden;
}
