import './popup-auth-error.scss';

import { useTranslation } from 'react-i18next';
import { useAuth } from '../../hooks/use-auth';

/** Shows why a sign-in or sign-out failed. The full-page Settings has the diagnostic details. */
export function PopupAuthError() {
  const { t } = useTranslation();
  const { error } = useAuth();

  if (!error) return null;

  return (
    <p className="popup-auth-error" role="alert">
      {t(error.message, { defaultValue: error.message })}
    </p>
  );
}
