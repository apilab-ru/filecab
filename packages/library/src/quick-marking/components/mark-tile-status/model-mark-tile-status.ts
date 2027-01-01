import { Status } from '@filecab/contracts';
import type { MarkPosterTileProps } from '../mark-poster-tile/model-mark-poster-tile';

/** Supplies the grid item and the actions of its status menu. */
export interface MarkTileStatusProps extends Omit<MarkPosterTileProps, 'onRetry' | 'onMark'> {
  id: string;
  name: string;
}

/** Lists the library statuses in the order of the Grid menu. */
export const MARK_TILE_MENU_STATUSES: readonly Status[] = [
  Status.Planned,
  Status.Process,
  Status.Complete,
  Status.Drop,
  Status.Hide,
];
