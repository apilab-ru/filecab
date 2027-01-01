import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog } from '@filecab/ui';
import type { MarkFinalizeDialogProps } from './model-mark-finalize-dialog';

/** Asks what to do with failed marks before the session finishes. */
export function MarkFinalizeDialog({ onBack, onLeave }: MarkFinalizeDialogProps) {
  const { t } = useTranslation();

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onBack();
      }}
      title={t('quickMarkingPageFailedTitle')}
      description={t('quickMarkingPageFailedText')}
    >
      <Button onClick={onBack}>{t('quickMarkingPageFailedBack')}</Button>
      <Button className="fc-button--primary" onClick={onLeave}>
        {t('quickMarkingPageFailedLeave')}
      </Button>
    </ConfirmDialog>
  );
}
