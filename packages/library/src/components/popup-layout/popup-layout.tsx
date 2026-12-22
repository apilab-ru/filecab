import './popup-layout.scss';

import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName, FILECAB_ICON_URL } from '@filecab/ui';
import { POPUP_MODES, type PopupLayoutProps } from './model-popup-layout';

/** Shows the popup header and the content of the open screen, without routing. */
export function PopupLayout({
  mode,
  iconUrl = FILECAB_ICON_URL,
  fullPageUrl,
  onModeChange,
  account,
  brandOnly,
  children,
}: PopupLayoutProps) {
  const { t } = useTranslation();

  return (
    <div className="popup">
      <aside className="popup__sidebar">
        <div className="popup__header">
          <div className="popup__brand">
            <img className="popup__mark" src={iconUrl} alt="" width="30" height="34" />
            Filecab
          </div>
          {!brandOnly && (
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
          {!brandOnly && (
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
              {account}
            </div>
          )}
        </div>
      </aside>
      <main className="popup__main">{children}</main>
    </div>
  );
}
