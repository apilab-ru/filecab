import './account-chip.scss';

import { Link } from 'react-router-dom';
import { AccountAvatar, useTranslation } from '@filecab/library';
import { SETTINGS_PATH } from '../../../home/models/home-links';
import type { AccountChipProps } from './model-account-chip';

/** Shows the signed-in account and opens Settings. */
export function AccountChip({ email }: AccountChipProps) {
  const { t } = useTranslation();

  return (
    <Link className="account-chip" to={SETTINGS_PATH}>
      <AccountAvatar username={null} email={email} />
      <span className="account-chip__name">{email ?? t('account')}</span>
    </Link>
  );
}
