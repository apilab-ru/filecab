import '../../styles/home-buttons.scss';
import './home-header-action.scss';

import { Link } from 'react-router-dom';
import { useTranslation } from '@filecab/library';
import { Icon, IconName } from '@filecab/ui';
import { AccountChip } from '../../../account/components/account-chip/account-chip';
import { CHROME_WEB_STORE_URL, WEB_LIBRARY_PATH } from '../../models/home-links';
import type { HomeHeaderActionProps } from './model-home-header-action';

/** Shows the account chip, Open web library with the extension, or Add to Chrome. */
export function HomeHeaderAction({ account, installed }: HomeHeaderActionProps) {
  const { t } = useTranslation();

  if (account)
    return (
      <div className="home-header-action">
        <AccountChip email={account.email} />
      </div>
    );

  if (installed)
    return (
      <Link
        className="home-button home-button--primary home-button--small home-header-action"
        to={WEB_LIBRARY_PATH}
      >
        {t('homeOpenWebLibrary')}
      </Link>
    );

  return (
    <a
      className="home-button home-button--primary home-button--small home-header-action"
      href={CHROME_WEB_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
    >
      <Icon name={IconName.Extension} />
      {t('homeAddToChrome')}
    </a>
  );
}
