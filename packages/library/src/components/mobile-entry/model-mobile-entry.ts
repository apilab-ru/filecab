import type { Category, Entry, Snapshot } from '@filecab/contracts';
import type { LibraryLayout } from '../../models/library-layout';
import type { CardAction } from '../library-card/model-library-card';

/**
 * Shows one saved entry or catalog result in the mobile layout, as a horizontal card or a compact
 * row. It takes the same data as the full-page card.
 */
export interface MobileEntryProps {
  entry?: Entry;
  /** The catalog metadata of a result. A saved entry uses its own snapshot. */
  snapshot?: Snapshot;
  category: Category;
  layout: LibraryLayout;
  edit?: () => void;
  remove?: () => void;
  primaryAction?: CardAction;
  /** Shows the average provider rating instead of the personal rating. */
  showProviderRating?: boolean;
  alert?: string;
  /** Shows status, progress and rating as text without controls, for a public library. */
  readOnly?: boolean;
}
