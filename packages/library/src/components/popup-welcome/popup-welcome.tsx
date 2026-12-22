import './popup-welcome.scss';

import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import { WELCOME_FEATURES, type PopupWelcomeProps } from './model-popup-welcome';

/** The first-run view of the popup: what an account gives, and the choice to use one. */
export function PopupWelcome({ websiteHost, busy, onContinue, onSkip }: PopupWelcomeProps) {
  const { t } = useTranslation();

  return (
    <div className="popup-welcome">
      <h1 className="popup-welcome__title">{t('welcomeTitle')}</h1>
      <p className="popup-welcome__text">{t('welcomeText')}</p>
      <ul className="popup-welcome__features">
        {WELCOME_FEATURES.map((feature) => (
          <li className="popup-welcome__feature" key={feature.label}>
            <Icon name={feature.icon} />
            {t(feature.label)}
          </li>
        ))}
      </ul>
      <Button
        className="fc-button--primary popup-welcome__continue"
        disabled={busy}
        onClick={onContinue}
      >
        <Icon name={IconName.Google} />
        {t('continueGoogle')}
      </Button>
      {websiteHost && (
        <p className="popup-welcome__note">{t('welcomeNote', { host: websiteHost })}</p>
      )}
      <Button className="popup-welcome__skip" onClick={onSkip}>
        {t('useWithoutAccount')}
      </Button>
    </div>
  );
}
