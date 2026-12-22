import './account-menu.scss';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../hooks/use-auth';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useSyncSettings } from '../../hooks/use-sync-settings';
import { useUsername } from '../../hooks/use-username';
import { SyncDisplayStatus } from '../../models/sync-display-status';
import { AccountAvatar } from '../account-avatar/account-avatar';
import { AccountMenuPanel } from '../account-menu-panel/account-menu-panel';
import type { AccountMenuProps } from './model-account-menu';

/** The avatar button and its menu. Escape, a click outside and a selection close the menu. */
export function AccountMenu({ account }: AccountMenuProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { busy, signOut, publicLibrary } = useAuth();
  const { syncSettings } = useSyncSettings();
  const username = useUsername(account.ownerId);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const warningId = useId();
  const warning = !!syncSettings?.accountIssue;

  useEffect(() => {
    if (!open) return;

    const press = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;

      // Without this, Escape closes the whole extension popup.
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', press);
    document.addEventListener('keydown', key);
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();

    return () => {
      document.removeEventListener('pointerdown', press);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  /** Moves the focus between the menu items with the arrow keys. */
  const move = (step: number) => {
    const items = Array.from(
      root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    items[(index + step + items.length) % items.length]?.focus();
  };

  return (
    <div
      className="account-menu"
      ref={root}
      onKeyDown={(event) => {
        if (!open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;

        event.preventDefault();
        move(event.key === 'ArrowDown' ? 1 : -1);
      }}
    >
      <button
        className="account-menu__trigger"
        type="button"
        ref={trigger}
        aria-label={t('account')}
        aria-describedby={warning ? warningId : undefined}
        title={warning ? t('syncStatusPaused') : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <AccountAvatar username={username} email={account.email} />
        {warning && (
          <span className="account-menu__warning" id={warningId}>
            <span className="account-menu__warning-text">{t('syncStatusPaused')}</span>
          </span>
        )}
      </button>
      {open && (
        <div className="account-menu__popover">
          <AccountMenuPanel
            id={panelId}
            username={username}
            email={account.email}
            sync={{
              status: syncSettings?.status ?? SyncDisplayStatus.Syncing,
              lastSuccess: syncSettings?.lastSuccess ?? null,
              locale,
              now: Date.now(),
            }}
            publicLibraryUrl={username ? publicLibrary.address(username) : null}
            busy={busy}
            onSignOut={() => void signOut()}
            onSelect={() => setOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
