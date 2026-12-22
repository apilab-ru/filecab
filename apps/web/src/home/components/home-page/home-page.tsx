import '../../styles/home-buttons.scss';
import './home-page.scss';

import { Link } from 'react-router-dom';
import { useTranslation } from '@filecab/library';
import { Icon, IconName } from '@filecab/ui';
import {
  CHROME_WEB_STORE_URL,
  FEATURES_ANCHOR,
  PUBLIC_LIBRARIES_PATH,
  SHARE_ANCHOR,
  WEB_LIBRARY_PATH,
} from '../../models/home-links';
import { HomeFooter } from '../home-footer/home-footer';
import { HomeHeader } from '../home-header/home-header';
import { HomeHero } from '../home-hero/home-hero';
import { SampleLibraries } from '../sample-libraries/sample-libraries';
import { useExtensionStatus } from '../../../shared-sign-in/use-extension-status';
import { useSectionScroll } from '../../use-section-scroll';
import { HOME_FEATURES, HOME_STEPS } from './model-home-page';

/** Shows the website home page: the product, its features, public libraries and the actions. */
export function HomePage() {
  const { t } = useTranslation();
  const { installed } = useExtensionStatus();

  useSectionScroll();

  return (
    <div className="home-page">
      <HomeHeader />
      <main>
        <HomeHero />
        <section className="home-page__section" aria-labelledby="home-steps-title">
          <div className="home-page__inner">
            <h2 className="home-page__heading" id="home-steps-title">
              {t('homeStepsTitle')}
            </h2>
            <ol className="home-page__steps">
              {HOME_STEPS.map((step, index) => (
                <li className="home-page__step" key={step.title}>
                  <span className="home-page__step-number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <div className="home-page__step-text">
                    <h3 className="home-page__item-title">{t(step.title)}</h3>
                    <p className="home-page__item-text">{t(step.text)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section
          className="home-page__section home-page__section--tinted"
          id={FEATURES_ANCHOR}
          aria-labelledby="home-features-title"
        >
          <div className="home-page__inner">
            <h2 className="home-page__heading" id="home-features-title">
              {t('homeFeaturesTitle')}
            </h2>
            <p className="home-page__lead">{t('homeFeaturesLead')}</p>
            <ul className="home-page__features">
              {HOME_FEATURES.map((feature) => (
                <li className="home-page__feature" key={feature.title}>
                  <span className="home-page__feature-icon">
                    <Icon name={feature.icon} />
                  </span>
                  <div className="home-page__feature-text">
                    <h3 className="home-page__item-title">{t(feature.title)}</h3>
                    <p className="home-page__item-text">{t(feature.text)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section
          className="home-page__section"
          id={SHARE_ANCHOR}
          aria-labelledby="home-share-title"
        >
          <div className="home-page__inner home-page__share">
            <div className="home-page__share-text">
              <h2 className="home-page__heading" id="home-share-title">
                {t('homeShareTitle')}
              </h2>
              <p className="home-page__lead">{t('homeShareText')}</p>
            </div>
            <SampleLibraries />
            <Link
              className="home-button home-button--wide home-page__browse"
              to={PUBLIC_LIBRARIES_PATH}
            >
              <Icon name={IconName.Users} />
              {t('homeBrowsePublic')}
            </Link>
          </div>
        </section>
        <section className="home-page__cta-section" aria-labelledby="home-cta-title">
          <div className="home-page__inner">
            <div className="home-page__cta">
              <div className="home-page__cta-text">
                <h2 className="home-page__cta-title" id="home-cta-title">
                  {t('homeCtaTitle')}
                </h2>
                <p className="home-page__cta-lead">{t('homeCtaText')}</p>
              </div>
              <div className="home-page__cta-actions">
                {!installed && (
                  <a
                    className="home-button home-page__cta-chrome"
                    href={CHROME_WEB_STORE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon name={IconName.Extension} />
                    {t('homeAddToChrome')}
                  </a>
                )}
                <Link className="home-button home-page__cta-library" to={WEB_LIBRARY_PATH}>
                  {t('homeOpenWebLibrary')}
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <HomeFooter />
    </div>
  );
}
