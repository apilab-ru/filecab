import '../../styles/home-buttons.scss';
import './home-hero.scss';

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@filecab/library';
import { Icon, IconName } from '@filecab/ui';
import { CHROME_WEB_STORE_URL, WEB_LIBRARY_PATH } from '../../models/home-links';
import { PopupPreview } from '../popup-preview/popup-preview';
import { useExtensionStatus } from '../../../shared-sign-in/use-extension-status';
import { COPY_MESSAGES, CopyResult } from './model-home-hero';

/** Introduces Filecab with the install and library actions and a picture of the popup. */
export function HomeHero() {
  const { t } = useTranslation();
  const { installed } = useExtensionStatus();
  const [copy, setCopy] = useState<CopyResult | null>(null);

  const copyInstallLink = () => {
    navigator.clipboard
      .writeText(CHROME_WEB_STORE_URL)
      .then(() => setCopy(CopyResult.Copied))
      .catch(() => setCopy(CopyResult.Failed));
  };

  return (
    <section className="home-hero" aria-labelledby="home-title">
      <div className="home-hero__inner">
        <div className="home-hero__text">
          <p className="home-hero__badge">{t('homeBadge')}</p>
          <h1 className="home-hero__title" id="home-title">
            {t('homeTitle')}
          </h1>
          <p className="home-hero__lead">{t('homeLead')}</p>
          <p className="home-hero__mobile-note">
            <Icon name={IconName.Extension} />
            {t('homeMobileNote')}
          </p>
          <div className="home-hero__actions">
            {!installed && (
              <a
                className="home-button home-button--primary home-hero__chrome"
                href={CHROME_WEB_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name={IconName.Extension} />
                {t('homeAddToChrome')}
              </a>
            )}
            <Link className="home-button home-hero__library" to={WEB_LIBRARY_PATH}>
              {t('homeOpenWebLibrary')}
              <Icon name={IconName.Forward} />
            </Link>
            <button className="home-button home-hero__copy" type="button" onClick={copyInstallLink}>
              <Icon name={IconName.Copy} />
              {t('homeCopyInstallLink')}
            </button>
          </div>
          <p className="home-hero__copy-result" role="status">
            {copy && t(COPY_MESSAGES[copy])}
          </p>
          <p className="home-hero__account">{t('homeAccountNote')}</p>
        </div>
        <PopupPreview />
      </div>
    </section>
  );
}
