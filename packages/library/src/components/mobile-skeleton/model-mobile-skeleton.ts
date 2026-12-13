import type { LibraryLayout } from '../../models/library-layout';

/** Selects the shape and the number of mobile skeleton cards or rows. */
export interface MobileSkeletonProps {
  layout: LibraryLayout;
  count?: number;
}
