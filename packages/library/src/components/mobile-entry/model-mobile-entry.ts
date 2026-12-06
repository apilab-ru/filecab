import type { LibraryLayout } from '../../models/library-layout';
import type { LibraryCardProps } from '../library-card/model-library-card';

/** Shows one saved entry or catalog result in the mobile layout with the data of the card. */
export interface MobileEntryProps extends LibraryCardProps {
  layout: LibraryLayout;
}
