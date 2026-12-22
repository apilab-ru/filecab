import './account-strip.scss';

import { useTranslation } from 'react-i18next';
import { Button, Icon, IconName } from '@filecab/ui';
import { AccountStripState } from '../../models/account-strip-state';
import { STRIP_ICONS, STRIP_TITLES, type AccountStripProps } from './model-account-strip';

/** Tells that the owner is signed out, or that synchronization is paused, with the actions. */
export function AccountStrip({
  state,
  email,
  busy,
  error,
  onSignIn,
  onClose,
  onSwitch,
  onMerge,
}: AccountStripProps) {
  const { t } = useTranslation();
  const signedOut = state === AccountStripState.SignedOut;

  return (
    <section className="account-strip" data-state={state} aria-label={t('account')}>
      <Icon name={STRIP_ICONS[state]} />
      <p className="account-strip__text">
        <strong>{t(STRIP_TITLES[state])}</strong>{' '}
        {signedOut
          ? t('notSignedInText')
          : t('libraryBelongsTo', { email: email ?? t('anotherAccount') })}
      </p>
      {state === AccountStripState.Conflict ? (
        <div className="account-strip__choices">
          <Button className="account-strip__button" disabled={busy} onClick={onSwitch}>
            {t('syncSwitchLibrary')}
          </Button>
          <Button className="account-strip__button" disabled={busy} onClick={onMerge}>
            {t('syncMergeLibrary')}
          </Button>
        </div>
      ) : (
        <Button
          className="fc-button--primary account-strip__button"
          disabled={busy}
          onClick={onSignIn}
        >
          {t('signIn')}
        </Button>
      )}
      {signedOut && (
        <button
          className="account-strip__close"
          type="button"
          aria-label={t('close')}
          onClick={onClose}
        >
          <Icon name={IconName.Close} />
        </button>
      )}
      {error && (
        <p className="account-strip__error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
