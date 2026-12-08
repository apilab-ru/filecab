import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import './account-deletion-settings.scss';

import { Button, ConfirmDialog } from '@filecab/ui';
import { useAuth } from '../../hooks/use-auth';
import { AccountDeletionError, AccountDeletionFailure } from '../../models/account-deletion';
import { AccountDeletionResult } from './model-account-deletion-settings';

const RESULT_MESSAGES: Record<
  AccountDeletionResult,
  'accountDeletionDone' | 'accountDeletionDeviceFailed'
> = {
  [AccountDeletionResult.Deleted]: 'accountDeletionDone',
  [AccountDeletionResult.DeviceKept]: 'accountDeletionDeviceFailed',
};

/** Deletes the signed-in account and all its data after a confirmation. */
export function AccountDeletionSettings() {
  const { t } = useTranslation();
  const { account, deleteAccount } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<AccountDeletionResult | null>(null);

  const confirm = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await deleteAccount();
      setResult(AccountDeletionResult.Deleted);
      setOpen(false);
    } catch (error) {
      if (
        error instanceof AccountDeletionError &&
        error.failure === AccountDeletionFailure.Device
      ) {
        setResult(AccountDeletionResult.DeviceKept);
        setOpen(false);
      } else setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="account-deletion-settings">
      <p className="account-deletion-settings__message">{t('accountDeletionDescription')}</p>
      <Button
        className="account-deletion-settings__delete"
        disabled={!account || busy}
        onClick={() => {
          setFailed(false);
          setResult(null);
          setOpen(true);
        }}
      >
        {t('accountDeletionButton')}
      </Button>
      {result && (
        <p className="account-deletion-settings__result" role="status">
          {t(RESULT_MESSAGES[result])}
        </p>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
        title={t('accountDeletionTitle')}
        description={t('accountDeletionWarning')}
      >
        {failed && (
          <p className="account-deletion-settings__error" role="alert">
            {t('accountDeletionFailed')}
          </p>
        )}
        <Button disabled={busy} onClick={() => setOpen(false)}>
          {t('Cancel')}
        </Button>
        <Button
          className="account-deletion-settings__confirm"
          disabled={busy}
          onClick={() => void confirm()}
        >
          {t('accountDeletionButton')}
        </Button>
      </ConfirmDialog>
    </div>
  );
}
