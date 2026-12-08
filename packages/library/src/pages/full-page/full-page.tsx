import { useTranslation } from 'react-i18next';
import '../../styles/interface-controls.scss';
import './full-page.scss';

import { Navigate, Route, Routes, useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import { Category } from '@filecab/contracts';
import { Button, Icon, IconName, FILECAB_ICON_URL, Select } from '@filecab/ui';
import {
  FULL_MODES,
  MODE_LABELS,
  NAV_ICONS,
} from '../../components/application-shell/model-application-shell';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useMobileLayout } from '../../hooks/use-mobile-layout';
import { LibraryMode } from '../../models/library-mode';
import { carriedParameters } from '../../domain/library-route';
import { LibraryPage } from '../library-page/library-page';
import { CatalogPage } from '../catalog-page/catalog-page';
import { SettingsPage } from '../settings-page/settings-page';
import type { FullPageProps } from './model-full-page';

/** Renders full-page navigation and routes while retaining the library adapter. */
export function FullPage({
  iconUrl = FILECAB_ICON_URL,
  children,
  renderLibrary,
  renderPublicLibrary,
}: FullPageProps) {
  const { t } = useTranslation();
  const mobile = useMobileLayout();
  const [parameters, setParameters] = useSearchParams();
  const view = parameters.get('view') === 'list' ? 'list' : 'grid';
  const setView = (value: string) => {
    const next = new URLSearchParams(parameters);
    next.set('view', value);
    setParameters(next, { replace: true });
  };
  const { locale, setLocale } = useInterfacePreferences();
  const route = useMatch('/:mode/:category');
  const settings = useMatch('/settings');
  const publicCategoryRoute = useMatch('/u/:username/:category');
  const publicRoute = useMatch('/u/:username');
  const username = renderPublicLibrary
    ? (publicCategoryRoute ?? publicRoute)?.params.username
    : undefined;
  const publicMode = username !== undefined;
  let mode = LibraryMode.Library;

  if (settings) mode = LibraryMode.Settings;

  if (route?.params.mode === LibraryMode.Catalog) mode = LibraryMode.Catalog;

  const routeCategory = publicMode ? publicCategoryRoute?.params.category : route?.params.category;
  const category = Object.values(Category).includes(routeCategory as Category)
    ? (routeCategory as Category)
    : Category.Anime;
  const modes = publicMode
    ? FULL_MODES.filter((nextMode) => nextMode !== LibraryMode.Catalog)
    : FULL_MODES;
  const routerNavigate = useNavigate();
  const navigate = (nextCategory: Category, nextMode: LibraryMode) => {
    if (nextCategory === category && nextMode === mode) return;

    if (nextMode === LibraryMode.Settings) {
      routerNavigate('/settings');

      return;
    }

    // Keep the layout and the filters that the next screen supports. See LIB-06.
    const kept = carriedParameters(parameters, mode, nextMode).toString();
    const search = kept ? `?${kept}` : '';

    if (publicMode && nextMode === LibraryMode.Library) {
      routerNavigate(`/u/${encodeURIComponent(username)}/${nextCategory}${search}`);

      return;
    }

    routerNavigate(`/${nextMode}/${nextCategory}${search}`);
  };

  const navigation = (
    <nav
      className={mobile ? 'full-page__tabs' : 'full-page__navigation'}
      aria-label={t('navigation')}
    >
      {modes.map((nextMode) => (
        <Button
          key={nextMode}
          aria-current={mode === nextMode ? 'page' : undefined}
          onClick={() => navigate(category, nextMode)}
        >
          <Icon name={NAV_ICONS[nextMode]} />
          {t(MODE_LABELS[nextMode])}
        </Button>
      ))}
    </nav>
  );
  const categories = Object.values(Category).map((nextCategory) => (
    <Button
      key={nextCategory}
      aria-current={category === nextCategory ? 'page' : undefined}
      onClick={() => navigate(nextCategory, mode)}
    >
      {t(nextCategory)}
    </Button>
  ));

  return (
    <div className="full-page">
      {mobile && (
        // The mobile layout replaces the sidebar with this header and a bottom tab bar.
        <header className="full-page__mobile-header">
          {mode === LibraryMode.Settings ? (
            <h1 className="full-page__mobile-title">{t('settings')}</h1>
          ) : (
            <>
              {publicMode && (
                <h1 className="full-page__public-title" id="public-library-heading">
                  {t('publicLibraryHeading', { username: username.toLowerCase() })}
                </h1>
              )}
              {/* The mobile header shows only the icon, in one row with the categories. */}
              <img
                className="full-page__mark full-page__mobile-mark"
                src={iconUrl}
                alt="Filecab"
                width="26"
                height="30"
              />
              <nav className="full-page__segments" aria-label={t('categories')}>
                {categories}
              </nav>
            </>
          )}
        </header>
      )}
      {!mobile && (
        <aside className="full-page__sidebar">
          <div className="full-page__header">
            <div className="full-page__brand">
              <img className="full-page__mark" src={iconUrl} alt="" width="30" height="34" />
              Filecab
            </div>
          </div>
          {navigation}
          <label className="interface-preference full-page__language">
            <span className="full-page__language-label">{t('language')}</span>
            <span className="full-page__language-control">
              <Icon name={IconName.Globe} />
              <Select
                className="interface-select"
                aria-label={t('language')}
                placeholder={t('language')}
                value={locale}
                onValueChange={setLocale}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'ru', label: 'Русский' },
                ]}
              />
            </span>
          </label>
        </aside>
      )}
      <main className="full-page__main">
        {!mobile && mode !== LibraryMode.Settings && (
          <nav className="full-page__categories" aria-label={t('categories')}>
            {publicMode && (
              <h1 className="full-page__public-title" id="public-library-heading">
                {t('publicLibraryHeading', { username: username.toLowerCase() })}
              </h1>
            )}
            {categories}
            <div className="full-page__views">
              <Button
                aria-label={t('listView')}
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
              >
                <Icon name={IconName.List} />
              </Button>
              <Button
                aria-label={t('gridView')}
                aria-pressed={view === 'grid'}
                onClick={() => setView('grid')}
              >
                <Icon name={IconName.Grid} />
              </Button>
            </div>
          </nav>
        )}
        {publicMode && renderPublicLibrary?.(username, category)}
        <LibraryPage hidden={mode !== LibraryMode.Library || publicMode}>
          {renderLibrary?.(category)}
          {children}
        </LibraryPage>
        <Routes>
          <Route path="/library/anime" element={null} />
          <Route path="/library/films" element={null} />
          <Route path="/library/tv" element={null} />
          <Route path="/catalog/anime" element={<CatalogPage category={category} />} />
          <Route path="/catalog/films" element={<CatalogPage category={category} />} />
          <Route path="/catalog/tv" element={<CatalogPage category={category} />} />
          <Route path="/settings" element={<SettingsPage popup={false} />} />
          {renderPublicLibrary && <Route path="/u/:username" element={null} />}
          {renderPublicLibrary && <Route path="/u/:username/:category" element={null} />}
          <Route path="*" element={<Navigate replace to="/library/anime" />} />
        </Routes>
      </main>
      {mobile && navigation}
    </div>
  );
}
