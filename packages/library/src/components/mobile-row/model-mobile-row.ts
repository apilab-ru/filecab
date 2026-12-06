import type { Entry, Snapshot } from '@filecab/contracts';
import type { CardAction } from '../library-card/model-library-card';

/** Shows one saved entry or catalog result as a compact row of the mobile list. */
export interface MobileRowProps {
  entry?: Entry;
  /** The catalog metadata of a result. A saved entry uses its own snapshot. */
  snapshot?: Snapshot;
  edit?: () => void;
  primaryAction?: CardAction;
  /** Shows the average provider rating instead of the personal rating. */
  showProviderRating?: boolean;
  alert?: string;
  readOnly?: boolean;
}
