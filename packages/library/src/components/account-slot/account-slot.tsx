import './account-slot.scss';

import { useTranslation } from 'react-i18next';
import { Button } from '@filecab/ui';
import { useAccountReady } from '../../hooks/use-account-ready';
import { useAuth } from '../../hooks/use-auth';
import { AccountMenu } from '../account-menu/account-menu';

/** The account place in the popup header: Sign in, or the avatar with the account menu. */
export function AccountSlot() {
  const { t } = useTranslation();
  const { account, busy, signIn } = useAuth();
  const ready = useAccountReady();

  if (!ready) return null;

  if (account) return <AccountMenu account={account} />;

  return (
    <Button
      className="fc-button--primary account-slot__sign-in"
      disabled={busy}
      onClick={() => void signIn()}
    >
      {t('signIn')}
    </Button>
  );
}
