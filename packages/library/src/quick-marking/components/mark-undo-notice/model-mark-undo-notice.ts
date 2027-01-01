/** Tells the result of a bulk skip and offers to reverse it. */
export interface MarkUndoNoticeProps {
  skippedCount: number;
  onUndo: () => void;
  onClose: () => void;
}
