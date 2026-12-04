import type { ReactNode, RefObject } from 'react';

/** Places the toolbar and the results of the library or the catalog. */
export interface ResultsRegionProps {
  mobile: boolean;
  /** The toolbar and the summary line. */
  controls: ReactNode;
  children: ReactNode;
  /** Receives the scrolling element, for example to scroll to the top. */
  regionRef?: RefObject<HTMLDivElement | null>;
}
