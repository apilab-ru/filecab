import type { LibraryLayout } from '../../models/library-layout';

/** Selects the loading layout without supplying fake catalog entries. */
export interface CatalogSkeletonProps {
  layout: LibraryLayout;
  /** The number of skeleton cards or rows: the page size. */
  count?: number;
}

/** The skeleton count of a screen without a page size, such as the mobile layout. */
export const DEFAULT_PLACEHOLDERS = 9;
