import type { DescriptionSource as CatalogDescriptionSource } from '@filecab/contracts';

/** Supplies the source of the description that the card or the editor shows. */
export interface DescriptionSourceProps {
  source: CatalogDescriptionSource | null;
}
