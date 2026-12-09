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
import { categoryCounts } from '../../domain/category-counts';
import { useWorkspace } from '../../hooks/use-workspace';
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
  publicCounts,
  homePath,
  publicLibrariesPath,
}: FullPageProps) {
  const { t } = useTranslation();
  const { state, toast } = useWorkspace();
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
  const routerNavigate = useNavigate();
  // The tabs of the Library screen and of a public library show the title counts.
  const counts = publicMode ? publicCounts : categoryCounts(state.rows.map(({ entry }) => entry));
  const showCounts = mode === LibraryMode.Library && (publicMode || Boolean(state.repository));
  const navigate = (nextCategory: Category, nextMode: LibraryMode, inPublic = false) => {
    if (nextCategory === category && nextMode === mode && inPublic === publicMode) return;

    if (nextMode === LibraryMode.Settings) {
      routerNavigate('/settings');

      return;
    }

    // Keep the layout and the filters that the next screen supports. See LIB-06.
    const kept = carriedParameters(parameters, mode, nextMode).toString();
    const search = kept ? `?${kept}` : '';

    if (inPublic && username !== undefined) {
      routerNavigate(`/u/${encodeURIComponent(username)}/${nextCategory}${search}`);

      return;
    }

    routerNavigate(`/${nextMode}/${nextCategory}${search}`);
  };

  const copyLink = () => {
    if (username === undefined) return;

    navigator.clipboard
      .writeText(`${window.location.origin}/u/${encodeURIComponent(username)}`)
      .then(() => toast(t('publicLibraryLinkCopied')))
      .catch(() => toast(t('publicLibraryLinkCopyFailed'), true));
  };
  const navigation = (
    <nav
      className={mobile ? 'full-page__tabs' : 'full-page__navigation'}
      aria-label={t('navigation')}
    >
      {homePath && (
        <Button onClick={() => routerNavigate(homePath)}>
          <Icon name={IconName.Home} />
          {t('navHome')}
        </Button>
      )}
      {FULL_MODES.filter((nextMode) => nextMode !== LibraryMode.Settings).map((nextMode) => (
        <Button
          key={nextMode}
          aria-current={!publicMode && mode === nextMode ? 'page' : undefined}
          onClick={() => navigate(category, nextMode)}
        >
          <Icon name={NAV_ICONS[nextMode]} />
          {t(MODE_LABELS[nextMode])}
        </Button>
      ))}
      {publicLibrariesPath && (
        <Button
          aria-current={publicMode ? 'page' : undefined}
          onClick={() => routerNavigate(publicLibrariesPath)}
        >
          <Icon name={IconName.Users} />
          {t('navUsers')}
        </Button>
      )}
      <span className="full-page__navigation-separator" aria-hidden="true" />
      <Button
        aria-current={mode === LibraryMode.Settings ? 'page' : undefined}
        onClick={() => navigate(category, LibraryMode.Settings)}
      >
        <Icon name={NAV_ICONS[LibraryMode.Settings]} />
        {t(MODE_LABELS[LibraryMode.Settings])}
      </Button>
    </nav>
  );
  const categories = Object.values(Category).map((nextCategory) => {
    const count = showCounts ? counts?.[nextCategory] : undefined;

    return (
      <Button
        key={nextCategory}
        aria-current={category === nextCategory ? 'page' : undefined}
        onClick={() => navigate(nextCategory, mode, publicMode)}
      >
        {t(nextCategory)}
        {count !== undefined && <span className="full-page__count">{count}</span>}
      </Button>
    );
  });
  const publicTitle = publicMode && (
    <div className="full-page__public-heading">
      {publicLibrariesPath && (
        <Button
          className="full-page__back"
          aria-label={t('publicLibraryBack')}
          onClick={() => routerNavigate(publicLibrariesPath)}
        >
          <Icon name={IconName.Back} />
        </Button>
      )}
      <h1 className="full-page__public-title" id="public-library-heading">
        {t('publicLibraryHeading', { username: username.toLowerCase() })}
      </h1>
    </div>
  );

  return (
    <div className="full-page">
      {mobile && (
        // The mobile layout replaces the sidebar with this header and a bottom tab bar.
        <header className="full-page__mobile-header">
          {mode === LibraryMode.Settings ? (
            <h1 className="full-page__mobile-title">{t('settings')}</h1>
          ) : (
            <>
              {publicTitle}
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
            {publicTitle}
            {categories}
            <div className="full-page__views">
              {publicMode && (
                <Button
                  className="full-page__copy"
                  aria-label={t('publicLibraryCopyLink')}
                  title={t('publicLibraryCopyLink')}
                  onClick={copyLink}
                >
                  <Icon name={IconName.Copy} />
                </Button>
              )}
              <span className="full-page__view-switch">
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
              </span>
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
