import './action-button.scss';

import { useState } from 'react';
import { Button, ConfirmDialog } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import type { ActionButtonProps } from './model-action-button';

/** Runs an operator action, after a confirmation when the action needs one. */
export function ActionButton({ label, disabled, confirm, onRun }: ActionButtonProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        className="action-button"
        disabled={disabled}
        onClick={() => (confirm ? setOpen(true) : onRun())}
      >
        {label}
      </Button>
      {confirm && (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title={confirm.title}
          description={confirm.description}
        >
          <Button onClick={() => setOpen(false)}>{t('Cancel')}</Button>
          <Button
            className="fc-button--primary"
            disabled={disabled}
            onClick={() => {
              setOpen(false);
              onRun();
            }}
          >
            {label}
          </Button>
        </ConfirmDialog>
      )}
    </>
  );
}
