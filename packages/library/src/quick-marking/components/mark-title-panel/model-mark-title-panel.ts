import type { Snapshot, Status } from '@filecab/contracts';

/** Supplies the loaded data and the actions of the title panel. */
export interface MarkTitlePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snapshot: Snapshot;
  title: string;
  /** Null when it is the same as the title or unknown. */
  originalTitle: string | null;
  /** The library status, or null without an entry or a status. */
  status: Status | null;
  disabled?: boolean;
  /** True after a failed save. The panel offers Retry. */
  failed?: boolean;
  onRetry: () => void;
  onSeen: () => void;
  onStatus: (status: Status | null) => void;
  onWantToWatch: () => void;
  onNotSeen: () => void;
  onDontRemember: () => void;
}
