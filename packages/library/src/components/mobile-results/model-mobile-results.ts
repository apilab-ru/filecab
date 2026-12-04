import type { ReactNode } from 'react';
import type { LibraryLayout } from '../../models/library-layout';

/** Lists mobile cards or rows of the library or the catalog. */
export interface MobileResultsProps {
  layout: LibraryLayout;
  label: string;
  children: ReactNode;
}
