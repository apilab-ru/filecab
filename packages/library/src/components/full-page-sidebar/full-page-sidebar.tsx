import { useTranslation } from 'react-i18next';
import { Icon, IconName } from '@filecab/ui';
import { LanguageSelect } from '../language-select/language-select';
import type { FullPageSidebarProps } from './model-full-page-sidebar';
import '../../styles/interface-controls.scss';
import './full-page-sidebar.scss';

/** Shows the brand, the navigation and the language of the desktop layout. */
export function FullPageSidebar({ iconUrl, navigation }: FullPageSidebarProps) {
  const { t } = useTranslation();

  return (
    <aside className="full-page-sidebar">
      <div className="full-page-sidebar__header">
        <div className="full-page-sidebar__brand">
          <img className="full-page-sidebar__mark" src={iconUrl} alt="" width="30" height="34" />
          Filecab
        </div>
      </div>
      {navigation}
      <label className="interface-preference full-page-sidebar__language">
        <span className="full-page-sidebar__language-label">{t('language')}</span>
        <span className="full-page-sidebar__language-control">
          <Icon name={IconName.Globe} />
          <LanguageSelect />
        </span>
      </label>
    </aside>
  );
}
