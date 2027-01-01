import { Status, type MarkDecisionKind } from '@filecab/contracts';
import type { MarkSeriesCount } from '../../models/mark-grid-item';

/** Supplies the current status of a title or a franchise and the actions of its status menu. */
export interface MarkTileStatusProps {
  /** The ID of the visible status text, for a description of another control. */
  id?: string;
  /** The title with its year, for the accessible names. */
  name: string;
  /** The library status, or null without an entry or a status. */
  status: Status | null;
  decision: MarkDecisionKind | null;
  /** True for a franchise. Its menu has group actions instead of the library statuses. */
  group?: boolean;
  /** The series count of a franchise with entries. Null without entries. */
  series?: MarkSeriesCount | null;
  /** True when No status can restore a mark of this session. */
  clearable: boolean;
  disabled?: boolean;
  className?: string;
  onClear: () => void;
  /** Opens the members of a franchise. */
  onChoose?: () => void;
  onWantToWatch?: () => void;
  onStatus: (status: Status) => void;
  onNotSeen: () => void;
  onDontRemember: () => void;
}

/** Lists the library statuses in the order of the menu. */
export const MARK_TILE_MENU_STATUSES: readonly Status[] = [
  Status.Planned,
  Status.Process,
  Status.Complete,
  Status.Drop,
  Status.Hide,
];
