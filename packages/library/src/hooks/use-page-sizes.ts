import { useLayoutEffect, useState, type RefObject } from 'react';
import { pageSizeOptions } from '../domain/page-size';
import {
  CARD_HEIGHT,
  GRID_COLUMN_QUERIES,
  GRID_GAP,
  GRID_PADDING,
  UNMEASURED_ROWS,
  WIDE_GRID_COLUMNS,
} from '../models/page-size';

/** The height of a result region with the unmeasured row count. */
const UNMEASURED_HEIGHT = GRID_PADDING + UNMEASURED_ROWS * (CARD_HEIGHT + GRID_GAP) - GRID_GAP;

/** Returns the grid column count of the current window width. */
function gridColumns(): number {
  return (
    GRID_COLUMN_QUERIES.find(({ query }) => matchMedia(query).matches)?.columns ?? WIDE_GRID_COLUMNS
  );
}

/** Returns the height of the result region in the container, or of the container itself. */
function regionHeight(container: HTMLElement): number {
  const region = container.querySelector<HTMLElement>('.title-results-region');

  return (region ?? container).clientHeight;
}

/**
 * Calculates the page size options from the grid columns and the height of the result region in
 * the container. The full page has a fixed height, so the region height does not depend on the
 * results. Until the first measurement, the options use three rows, and `measured` is false. See
 * library-ui.md#page-size.
 */
export function usePageSizeOptions(container: RefObject<HTMLElement | null>): {
  sizes: number[];
  measured: boolean;
} {
  const [layout, setLayout] = useState({
    columns: WIDE_GRID_COLUMNS,
    height: UNMEASURED_HEIGHT,
    measured: false,
  });

  useLayoutEffect(() => {
    const element = container.current;

    if (!element) return;

    const measure = () => {
      const next = { columns: gridColumns(), height: regionHeight(element), measured: true };

      // A hidden region, for example on another tab, has no height. Keep the last options.
      if (next.height > 0)
        setLayout((current) =>
          current.measured && current.columns === next.columns && current.height === next.height
            ? current
            : next,
        );
    };
    // The observer also sees a height change of the container without a window resize.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);

    measure();
    observer?.observe(element);
    window.addEventListener('resize', measure);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [container]);

  return { sizes: pageSizeOptions(layout.columns, layout.height), measured: layout.measured };
}
