import type { MarkBatchBarProps } from '../mark-batch-bar/model-mark-batch-bar';
import type { MarkGridProps } from '../mark-grid/model-mark-grid';
import type { MarkUndoNoticeProps } from '../mark-undo-notice/model-mark-undo-notice';

/** Configures one Grid page: its tiles, the batch bar and the message of the last bulk skip. */
export type MarkGridPageProps = MarkGridProps &
  Omit<MarkBatchBarProps, 'total' | 'disabled'> & {
    /** Moves the focus to the first item when the page opens. */
    focusFirst: boolean;
    /** Null without a message. */
    notice: MarkUndoNoticeProps | null;
  };
