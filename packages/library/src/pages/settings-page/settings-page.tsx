import { Fragment, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageSelect } from '../../components/language-select/language-select';
import { AuthControls } from '../../components/auth-controls/auth-controls';
import { BackupSettings } from '../../components/backup-settings/backup-settings';
import { LibraryImportSettings } from '../../components/library-import-settings/library-import-settings';
import { CatalogMatchSettings } from '../../components/catalog-match-settings/catalog-match-settings';
import { PublicLibrarySettings } from '../../components/public-library-settings/public-library-settings';
import { ListSyncSettings } from '../../components/list-sync-settings/list-sync-settings';
import { AccountDeletionSettings } from '../../components/account-deletion-settings/account-deletion-settings';
import '../../styles/interface-controls.scss';
import './settings-page.scss';

import { Button, Icon, IconName } from '@filecab/ui';
import type { CatalogMatchTarget } from '@filecab/contracts';
import { useAuth } from '../../hooks/use-auth';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useMobileLayout } from '../../hooks/use-mobile-layout';
import { useSyncSettings } from '../../hooks/use-sync-settings';
import { PUBLIC_LIBRARY_SETTINGS_ANCHOR } from '../../models/settings-anchor';
import { Theme } from '../../models/theme';
import type { SettingsPageProps } from './model-settings-page';

/** Renders account, synchronization, appearance, and popup language settings. */
export function SettingsPage({ popup, restoreUrl }: SettingsPageProps) {
  const { t } = useTranslation();
  const { locale, theme, setTheme } = useInterfacePreferences();
  const { syncSettings, setSyncPanel } = useSyncSettings();
  const { account, publicLibrary, listSync, catalogMatch } = useAuth();
  // The popup keeps its own settings layout.
  const mobile = useMobileLayout() && !popup;
  // Entries of the latest import. The catalog data job starts for them.
  const [imported, setImported] = useState<CatalogMatchTarget[] | null>(null);

  const { hash } = useLocation();
  const publicLibrarySection = useRef<HTMLElement>(null);
  const ownerId = account?.ownerId;

  // The section shows only after the account loads, so the browser cannot scroll to the anchor.
  useEffect(() => {
    if (ownerId && hash === `#${PUBLIC_LIBRARY_SETTINGS_ANCHOR}`)
      publicLibrarySection.current?.scrollIntoView();
  }, [hash, ownerId]);

  const language = (
    <label className="interface-preference">
      {t('language')}
      <LanguageSelect />
    </label>
  );
  const accountCards = (
    <>
      <section className="settings-card">
        <h2 className="settings-card__title">{t('account')}</h2>
        <AuthControls />
      </section>
      <section className="settings-card">
        <h2 className="settings-card__title">{t('sync')}</h2>
        <div className="settings-sync">
          <Button
            className="fc-button--primary settings-sync__button"
            disabled={!syncSettings?.enabled}
            onClick={() => syncSettings?.refresh()}
          >
            <Icon name={IconName.Refresh} />
            {t('syncNow')}
          </Button>
          {syncSettings?.lastSuccess && (
            <p className="settings-sync__success">
              <Icon name={IconName.Check} />
              <span>
                {t(syncSettings.online ? 'lastRefresh' : 'lastSuccessfulSync')}:{' '}
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(syncSettings.lastSuccess)}
              </span>
            </p>
          )}
          <p className="settings-sync__message" role="status">
            {syncSettings?.message ?? t('syncSignIn')}
          </p>
          <div className="settings-sync__panel" ref={setSyncPanel} />
        </div>
      </section>
    </>
  );
  const sharingCards = (
    <>
      {account && (
        <section
          ref={publicLibrarySection}
          id={PUBLIC_LIBRARY_SETTINGS_ANCHOR}
          className="settings-card"
        >
          <h2 className="settings-card__title">{t('publicLibrary')}</h2>
          <PublicLibrarySettings
            key={account.ownerId}
            ownerId={account.ownerId}
            repository={publicLibrary}
          />
        </section>
      )}
      {account && (
        <ListSyncSettings key={account.ownerId} ownerId={account.ownerId} repository={listSync} />
      )}
    </>
  );
  const dataCards = (
    <>
      <section className="settings-card">
        <h2 className="settings-card__title">{t('backup')}</h2>
        <BackupSettings restoreUrl={restoreUrl} />
      </section>
      <section className="settings-card">
        <h2 className="settings-card__title">{t('libraryImport')}</h2>
        <LibraryImportSettings importUrl={restoreUrl} onImported={setImported} />
      </section>
      {account && (
        <section className="settings-card">
          <h2 className="settings-card__title">{t('catalogMatch')}</h2>
          <CatalogMatchSettings
            key={account.ownerId}
            ownerId={account.ownerId}
            repository={catalogMatch}
            imported={imported}
          />
        </section>
      )}
      <section className="settings-card">
        <h2 className="settings-card__title">{t('accountDeletion')}</h2>
        <AccountDeletionSettings />
      </section>
    </>
  );
  const themeCard = (
    <section className="settings-card">
      {/* In the mobile layout, the Appearance caption names this card. */}
      {!mobile && <h2 className="settings-card__title">{t('theme')}</h2>}
      <div className="settings-appearance" role="group" aria-label={t('theme')}>
        <Button aria-pressed={theme === Theme.Light} onClick={() => setTheme(Theme.Light)}>
          <Icon name={IconName.Sun} />
          {t('light')}
        </Button>
        <Button aria-pressed={theme === Theme.Dark} onClick={() => setTheme(Theme.Dark)}>
          <Icon name={IconName.Moon} />
          {t('dark')}
        </Button>
      </div>
      {/* The mobile layout has no sidebar, so Appearance has the language. */}
      {mobile && <div className="settings-card__language">{language}</div>}
    </section>
  );

  // Keys keep the state of each card, such as an open dialog, when the layout changes.
  const groups = mobile
    ? [
        <h2 key="account-caption" className="settings-content__caption">
          {t('accountAndSync')}
        </h2>,
        <Fragment key="account">{accountCards}</Fragment>,
        <h2 key="appearance-caption" className="settings-content__caption">
          {t('appearance')}
        </h2>,
        <Fragment key="theme">{themeCard}</Fragment>,
        <h2 key="data-caption" className="settings-content__caption">
          {t('yourData')}
        </h2>,
        <Fragment key="data">{dataCards}</Fragment>,
        <Fragment key="sharing">{sharingCards}</Fragment>,
      ]
    : [
        <Fragment key="account">{accountCards}</Fragment>,
        <Fragment key="sharing">{sharingCards}</Fragment>,
        <Fragment key="data">{dataCards}</Fragment>,
        // The popup uses the theme of the active page, so it has no theme choice.
        ...(popup ? [] : [<Fragment key="theme">{themeCard}</Fragment>]),
      ];

  return (
    <div className="settings-content">
      {groups}
      {popup && <section className="settings-card settings-card--language">{language}</section>}
    </div>
  );
}
