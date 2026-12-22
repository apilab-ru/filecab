import './account-menu-panel.scss';

import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { AccountAvatar } from '../account-avatar/account-avatar';
import { SyncStatusRow } from '../sync-status-row/sync-status-row';
import type { AccountMenuPanelProps } from './model-account-menu-panel';

/** Shows the account, its synchronization status and the account actions. */
export function AccountMenuPanel({
  id,
  username,
  email,
  sync,
  publicLibraryUrl,
  busy,
  onSignOut,
  onSelect,
}: AccountMenuPanelProps) {
  const { t } = useTranslation();

  return (
    <div className="account-menu-panel" id={id}>
      <div className="account-menu-panel__account">
        <AccountAvatar username={username} email={email} />
        <div className="account-menu-panel__names">
          {username && <span className="account-menu-panel__username">{username}</span>}
          {email && <span className="account-menu-panel__email">{email}</span>}
          {!username && !email && (
            <span className="account-menu-panel__username">{t('Signed in')}</span>
          )}
        </div>
      </div>
      <SyncStatusRow {...sync} />
      <div className="account-menu-panel__items" role="menu" aria-label={t('account')}>
        {publicLibraryUrl && (
          <a
            className="account-menu-panel__item"
            role="menuitem"
            href={publicLibraryUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={onSelect}
          >
            <Icon name={IconName.Users} />
            {t('myPublicLibrary')}
          </a>
        )}
        <button
          className="account-menu-panel__item"
          type="button"
          role="menuitem"
          disabled={busy}
          onClick={() => {
            onSelect();
            onSignOut();
          }}
        >
          <Icon name={IconName.SignOut} />
          {t('Sign out')}
        </button>
      </div>
    </div>
  );
}
