import './popup-layout.scss';

import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName, FILECAB_ICON_URL } from '@filecab/ui';
import { LibraryMode } from '../../models/library-mode';
import { POPUP_MODES, type PopupLayoutProps } from './model-popup-layout';

/** Shows the popup header and the content of the open screen, without routing. */
export function PopupLayout({
  mode,
  iconUrl = FILECAB_ICON_URL,
  fullPageUrl,
  onModeChange,
  onSettings,
  onBack,
  children,
}: PopupLayoutProps) {
  const { t } = useTranslation();
  const settings = mode === LibraryMode.Settings;

  return (
    <div className="popup">
      <aside className="popup__sidebar">
        <div className="popup__header">
          {settings && (
            <>
              <Button className="popup__back" aria-label={t('back')} onClick={onBack}>
                <Icon name={IconName.Back} />
              </Button>
              <h1 className="popup__title">{t('settings')}</h1>
            </>
          )}
          <div className="popup__brand">
            <img className="popup__mark" src={iconUrl} alt="" width="30" height="34" />
            Filecab
          </div>
          {!settings && (
            <nav className="popup__navigation" aria-label={t('navigation')}>
              {POPUP_MODES.map((route) => (
                <Button
                  key={route}
                  aria-current={mode === route ? 'page' : undefined}
                  title={t(`${route}Hint`)}
                  onClick={() => onModeChange(route)}
                >
                  {t(route)}
                </Button>
              ))}
            </nav>
          )}
          {!settings && (
            <div className="popup__header-actions">
              {fullPageUrl && (
                <a
                  className="popup__external"
                  aria-label={t('fullPage')}
                  title={t('fullPage')}
                  href={fullPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Icon name={IconName.External} />
                </a>
              )}
              <Button
                className="popup__icon-button"
                aria-label={t('settings')}
                onClick={onSettings}
              >
                <Icon name={IconName.Settings} />
              </Button>
            </div>
          )}
        </div>
      </aside>
      <main className="popup__main">{children}</main>
    </div>
  );
}
