import type { CatalogRecord } from '@filecab/contracts';

/** Supplies one normalized catalog record to an identity-aware result card. */
export interface CatalogResultProps {
  record: CatalogRecord;
  /** Shows saved state as text and offers only the main action, without edit or delete. */
  readOnly?: boolean;
  /** Shows the mobile card with swipe actions instead of the full-page card. */
  mobile?: boolean;
}
