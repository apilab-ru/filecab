import { useTranslation } from 'react-i18next';
import type { FullPageMobileHeaderProps } from './model-full-page-mobile-header';
import './full-page-mobile-header.scss';

/**
 * Shows the header of the mobile layout. With the bottom tab bar, it replaces the sidebar. The
 * header shows only the icon, in one row with the categories.
 */
export function FullPageMobileHeader({
  iconUrl,
  settings,
  heading,
  categories,
}: FullPageMobileHeaderProps) {
  const { t } = useTranslation();

  return (
    <header className="full-page-mobile-header">
      {settings ? (
        <h1 className="full-page-mobile-header__title">{t('settings')}</h1>
      ) : (
        <>
          {heading}
          <img
            className="full-page-mobile-header__mark"
            src={iconUrl}
            alt="Filecab"
            width="26"
            height="30"
          />
          <nav className="full-page-mobile-header__segments" aria-label={t('categories')}>
            {categories}
          </nav>
        </>
      )}
    </header>
  );
}
