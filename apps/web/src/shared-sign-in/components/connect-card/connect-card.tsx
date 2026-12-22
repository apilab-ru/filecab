import './connect-card.scss';

import { Link } from 'react-router-dom';
import { useTranslation } from '@filecab/library';
import { Button } from '@filecab/ui';
import { CHROME_WEB_STORE_URL, WEB_LIBRARY_PATH } from '../../../home/models/home-links';
import { ConnectState } from '../../models/sharing';
import { CONNECT_MESSAGES, type ConnectCardProps } from './model-connect-card';

/** Shows one state of the extension link in a centered card. */
export function ConnectCard({ state, email, onContinue, onRetry }: ConnectCardProps) {
  const { t } = useTranslation();
  const busy = state === ConnectState.Checking || state === ConnectState.Connecting;
  const retry = state === ConnectState.Expired || state === ConnectState.Failed;

  return (
    <section className="connect-card" aria-labelledby="connect-title">
      <h1 className="connect-card__title" id="connect-title">
        {t('connectTitle')}
      </h1>
      {busy && <span className="connect-card__spinner" aria-hidden="true" />}
      <p className="connect-card__text" role="status">
        {t(CONNECT_MESSAGES[state], { email: email ?? t('connectYourAccount') })}
      </p>
      {state === ConnectState.NoExtension && (
        <a
          className="connect-card__link"
          href={CHROME_WEB_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t('connectInstall')}
        </a>
      )}
      {state === ConnectState.SignedOut && (
        <Button className="fc-button--primary connect-card__action" onClick={onContinue}>
          {t('continueGoogle')}
        </Button>
      )}
      {state === ConnectState.Connected && (
        <Link className="connect-card__link" to={WEB_LIBRARY_PATH}>
          {t('homeOpenWebLibrary')}
        </Link>
      )}
      {retry && (
        <Button className="fc-button--primary connect-card__action" onClick={onRetry}>
          {t('retry')}
        </Button>
      )}
    </section>
  );
}
