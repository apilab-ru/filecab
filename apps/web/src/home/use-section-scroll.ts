import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Scrolls to the section that the URL hash names. The first scroll is instant, because the page
 * opens there. A later hash change scrolls smoothly, like a click on a section link.
 */
export function useSectionScroll() {
  const { hash } = useLocation();
  const opened = useRef(false);

  useEffect(() => {
    const first = !opened.current;
    opened.current = true;
    const id = decodeURIComponent(hash.slice(1));

    if (!id) return;

    document.getElementById(id)?.scrollIntoView({ behavior: first ? 'instant' : 'smooth' });
  }, [hash]);
}
