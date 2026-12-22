import '../../styles/home-buttons.scss';
import './home-header.scss';

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth, useTranslation } from '@filecab/library';
import { FILECAB_ICON_URL, Icon, IconName } from '@filecab/ui';
import { FEATURES_ANCHOR, SHARE_ANCHOR, WEB_LIBRARY_PATH } from '../../models/home-links';
import { useExtensionStatus } from '../../../shared-sign-in/use-extension-status';
import { HomeHeaderAction } from '../home-header-action/home-header-action';

/** Shows the logo, the section links and the header action. Narrow screens put the links in a menu. */
export function HomeHeader() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { account } = useAuth();
  const { installed } = useExtensionStatus();

  useEffect(() => {
    if (!open) return;

    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('keydown', close);

    return () => document.removeEventListener('keydown', close);
  }, [open]);

  const closeMenu = () => setOpen(false);

  return (
    <header className="home-header" data-open={open || undefined}>
      <div className="home-header__inner">
        <Link className="home-header__brand" to="/">
          <img className="home-header__mark" src={FILECAB_ICON_URL} alt="" width="26" height="30" />
          Filecab
        </Link>
        <nav className="home-header__navigation" id="home-menu" aria-label={t('navigation')}>
          <a className="home-header__link" href={`#${FEATURES_ANCHOR}`} onClick={closeMenu}>
            {t('homeFeaturesLink')}
          </a>
          <a className="home-header__link" href={`#${SHARE_ANCHOR}`} onClick={closeMenu}>
            {t('homePublicLibrariesLink')}
          </a>
          <Link className="home-header__link" to={WEB_LIBRARY_PATH}>
            {t('homeWebLibrary')}
          </Link>
        </nav>
        <Link className="home-header__library" to={WEB_LIBRARY_PATH}>
          {t('homeWebLibrary')}
        </Link>
        <HomeHeaderAction account={account} installed={installed} />
        <button
          className="home-header__menu"
          type="button"
          aria-label={t('homeMenu')}
          aria-expanded={open}
          aria-controls="home-menu"
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name={open ? IconName.Close : IconName.Menu} />
        </button>
      </div>
    </header>
  );
}
