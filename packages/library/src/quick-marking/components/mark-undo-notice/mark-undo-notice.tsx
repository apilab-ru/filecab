import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import type { MarkUndoNoticeProps } from './model-mark-undo-notice';
import './mark-undo-notice.scss';

/**
 * Shows the number of skipped titles with Undo. It has no timer. Undo also stays in the progress
 * bar after the message is closed.
 */
export function MarkUndoNotice({ skippedCount, onUndo, onClose }: MarkUndoNoticeProps) {
  const { t } = useTranslation();

  return (
    <div className="mark-undo-notice">
      <span className="mark-undo-notice__message" role="status">
        {t('quickMarkingGridSkipped', { count: skippedCount })}
      </span>
      <Button className="mark-undo-notice__undo" onClick={onUndo}>
        {t('Undo')}
      </Button>
      <button
        type="button"
        className="mark-undo-notice__close"
        aria-label={t('closeMessage')}
        onClick={onClose}
      >
        <Icon name={IconName.Close} />
      </button>
    </div>
  );
}
