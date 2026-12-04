import type { CatalogRecord } from '@filecab/contracts';
import type { LibraryLayout } from '../../models/library-layout';

/** Supplies one normalized catalog record to an identity-aware result card. */
export interface CatalogResultProps {
  record: CatalogRecord;
  /** Shows saved state as text and offers only the main action, without edit or delete. */
  readOnly?: boolean;
  /** Shows the mobile card or row in this layout instead of the full-page card. */
  mobileLayout?: LibraryLayout;
}
