import type { MarkDecisionKind, Snapshot, Status } from '@filecab/contracts';

/** The title that the panel shows and the actions on it. */
export interface MarkTitleHostProps {
  /** Null when the snapshot is not loaded. */
  snapshot: Snapshot | null;
  status: Status | null;
  decision: MarkDecisionKind | null;
  /** True when No status can restore a mark of this session. */
  clearable: boolean;
  disabled?: boolean;
  failed?: boolean;
  onClose: () => void;
  onRetry: () => void;
  onSeen: () => void;
  onStatus: (status: Status) => void;
  onClear: () => void;
  onNotSeen: () => void;
  onDontRemember: () => void;
}
