import './home-footer.scss';

import { Link } from 'react-router-dom';
import { TmdbAttribution, useInterfacePreferences, useTranslation } from '@filecab/library';
import { FILECAB_ICON_URL, Icon, IconName, Select } from '@filecab/ui';
import { SETTINGS_PATH, SHARE_ANCHOR, WEB_LIBRARY_PATH } from '../../models/home-links';
import { LANGUAGE_OPTIONS } from './model-home-footer';

/** Shows the site links and the interface language control. */
export function HomeFooter() {
  const { t } = useTranslation();
  const { locale, setLocale } = useInterfacePreferences();

  return (
    <footer className="home-footer">
      <div className="home-footer__inner">
        <nav className="home-footer__navigation" aria-label={t('homeFooterNavigation')}>
          <span className="home-footer__brand">
            <img
              className="home-footer__mark"
              src={FILECAB_ICON_URL}
              alt=""
              width="18"
              height="21"
            />
            Filecab
          </span>
          <Link className="home-footer__link" to={WEB_LIBRARY_PATH}>
            {t('homeWebLibrary')}
          </Link>
          <a className="home-footer__link" href={`#${SHARE_ANCHOR}`}>
            {t('homePublicLibrariesLink')}
          </a>
          <Link className="home-footer__link" to={SETTINGS_PATH}>
            {t('settings')}
          </Link>
        </nav>
        <span className="home-footer__language">
          <Icon name={IconName.Globe} />
          <Select
            className="home-footer__select"
            aria-label={t('language')}
            placeholder={t('language')}
            value={locale}
            onValueChange={setLocale}
            options={LANGUAGE_OPTIONS}
          />
        </span>
        <TmdbAttribution />
      </div>
    </footer>
  );
}
