import type { MarkPosterTileProps } from '../mark-poster-tile/model-mark-poster-tile';
import type { MarkGridItem } from '../../models/mark-grid-item';

/** The tile actions that the Grid passes to each tile. */
export type MarkTileActions = Omit<MarkPosterTileProps, 'item'>;

/** Configures the tiles of one batch. */
export interface MarkGridProps extends MarkTileActions {
  items: MarkGridItem[];
  columns: number;
}
