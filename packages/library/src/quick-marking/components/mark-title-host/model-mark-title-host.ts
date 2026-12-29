import type { Snapshot, Status } from '@filecab/contracts';

/** The title that the panel shows and the actions on it. */
export interface MarkTitleHostProps {
  /** Null when the snapshot is not loaded. */
  snapshot: Snapshot | null;
  status: Status | null;
  disabled?: boolean;
  failed?: boolean;
  onClose: () => void;
  onRetry: () => void;
  onSeen: () => void;
  onStatus: (status: Status | null) => void;
  onWantToWatch: () => void;
  onNotSeen: () => void;
  onDontRemember: () => void;
}
