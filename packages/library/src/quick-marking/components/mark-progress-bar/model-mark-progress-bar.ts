import type { MarkSessionProgressCount } from '../../session/models/mark-session-state';

/** Shows the progress of the session and the Undo control of both views. */
export interface MarkProgressBarProps extends MarkSessionProgressCount {
  canUndo: boolean;
  onUndo: () => void;
}
