import './admin-page.scss';

import { useQuery } from '@tanstack/react-query';
import { AuthControls, useTranslation } from '@filecab/library';
import { currentAccount } from '../../../auth/session';
import { AdminError } from '../admin-error/admin-error';
import { AdminPanel } from '../admin-panel/admin-panel';

/** Shows the admin panel to an operator, and the reason it stays closed to anybody else. */
export function AdminPage() {
  const { t } = useTranslation();
  const account = useQuery({
    queryKey: ['account'],
    queryFn: ({ signal }) => currentAccount(signal),
  });

  if (account.data?.operator)
    return <AdminPanel key={account.data.ownerId} ownerId={account.data.ownerId} />;

  return (
    <div className="admin-page">
      <h1 className="admin-page__title">{t('navAdmin')}</h1>
      {account.isPending && <p className="admin-page__message">{t('adminLoading')}</p>}
      {account.isError && !account.data && (
        <AdminError error={account.error} onRetry={() => void account.refetch()} />
      )}
      {account.data === null && <AuthControls />}
      {account.data && (
        <p className="admin-page__message" role="alert">
          {t('adminAccessRequired')}
        </p>
      )}
    </div>
  );
}
