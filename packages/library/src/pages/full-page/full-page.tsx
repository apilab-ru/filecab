import { useTranslation } from 'react-i18next';
import './full-page.scss';

import { Navigate, Route, Routes } from 'react-router-dom';
import { Category } from '@filecab/contracts';
import { FILECAB_ICON_URL } from '@filecab/ui';
import { FullPageNavigation } from '../../components/full-page-navigation/full-page-navigation';
import { FullPageCategories } from '../../components/full-page-categories/full-page-categories';
import { PublicLibraryHeading } from '../../components/public-library-heading/public-library-heading';
import { FullPageViewActions } from '../../components/full-page-view-actions/full-page-view-actions';
import { FullPageSidebar } from '../../components/full-page-sidebar/full-page-sidebar';
import { FullPageMobileHeader } from '../../components/full-page-mobile-header/full-page-mobile-header';
import { useMobileLayout } from '../../hooks/use-mobile-layout';
import { LibraryMode } from '../../models/library-mode';
import { categoryCounts } from '../../domain/category-counts';
import { useWorkspace } from '../../hooks/use-workspace';
import { LibraryPage } from '../library-page/library-page';
import { CatalogPage } from '../catalog-page/catalog-page';
import { SettingsPage } from '../settings-page/settings-page';
import { useFullPageRoute } from './use-full-page-route';
import { FULL_SCREEN_MODES } from '../../components/application-shell/model-application-shell';
import type { FullPageProps, FullPageScreen } from './model-full-page';

const CATEGORIES = Object.values(Category);

const NO_SCREENS: FullPageScreen[] = [];

/** Renders full-page navigation and routes while retaining the library adapter. */
export function FullPage({
  iconUrl = FILECAB_ICON_URL,
  children,
  renderLibrary,
  renderPublicLibrary,
  publicLibraries,
  publicCounts,
  homePath,
  publicLibrariesPath,
  admin,
  adminPath,
  feature,
}: FullPageProps) {
  const { t } = useTranslation();
  const { state } = useWorkspace();
  const mobile = useMobileLayout();
  const screens = feature?.screens ?? NO_SCREENS;
  const featureModes = screens.map((screen) => screen.mode);
  const {
    mode,
    category,
    username,
    publicLibraries: publicLibrariesOpen,
    publicMode,
    admin: adminOpen,
    layout,
    setLayout,
    navigate,
    open,
  } = useFullPageRoute(Boolean(renderPublicLibrary), Boolean(admin), featureModes);
  const screen = screens.find((value) => value.mode === mode);
  const settings = mode === LibraryMode.Settings;
  // The tabs of the Library screen and of a public library show the title counts.
  const showCounts =
    !adminOpen && mode === LibraryMode.Library && (publicMode || Boolean(state.repository));
  let mobileTitle: string | undefined;

  if (settings) mobileTitle = t('settings');

  if (publicLibrariesOpen) mobileTitle = t('publicLibrariesTitle');

  if (adminOpen) mobileTitle = t('navAdmin');

  let counts: Partial<Record<Category, number>> | undefined;

  if (showCounts)
    counts = publicMode ? publicCounts : categoryCounts(state.rows.map(({ entry }) => entry));

  const navigation = (
    <FullPageNavigation
      mobile={mobile}
      mode={mode}
      publicMode={publicMode}
      onNavigate={(nextMode) => navigate(category, nextMode)}
      onOpen={open}
      homePath={homePath}
      publicLibrariesPath={publicLibrariesPath}
      adminMode={adminOpen}
      adminPath={adminPath}
      modes={[...FULL_SCREEN_MODES, ...featureModes]}
    />
  );
  const categories = (
    <FullPageCategories
      category={category}
      counts={counts}
      onSelect={(nextCategory) => navigate(nextCategory, mode, publicMode)}
    />
  );
  const publicHeading = username !== undefined && (
    <PublicLibraryHeading
      username={username}
      onBack={publicLibrariesPath ? () => open(publicLibrariesPath) : undefined}
    />
  );

  // A feature screen shows the library content in place of the library browser.
  const libraryShown = mode === LibraryMode.Library || Boolean(screen);
  const libraryMenu =
    libraryShown && !publicMode && !adminOpen && feature?.renderMenu?.({ mode, category });

  return (
    <div className="full-page">
      {mobile ? (
        <FullPageMobileHeader
          iconUrl={iconUrl}
          title={mobileTitle}
          heading={publicHeading}
          categories={categories}
          menu={libraryMenu}
        />
      ) : (
        <FullPageSidebar iconUrl={iconUrl} navigation={navigation} />
      )}
      <main className="full-page__main">
        {!mobile && !settings && !publicLibrariesOpen && !adminOpen && (
          <nav className="full-page__categories" aria-label={t('categories')}>
            {publicHeading}
            {categories}
            {!screen?.hidesViewActions && (
              <FullPageViewActions layout={layout} onLayoutChange={setLayout} username={username} />
            )}
            {libraryMenu}
          </nav>
        )}
        {publicLibrariesOpen && publicLibraries}
        {username !== undefined && renderPublicLibrary?.(username, category)}
        <LibraryPage hidden={!libraryShown || publicMode || adminOpen}>
          {renderLibrary?.(category)}
          {children}
        </LibraryPage>
        <Routes>
          {CATEGORIES.map((routeCategory) => (
            <Route
              key={`library-${routeCategory}`}
              path={`/library/${routeCategory}`}
              element={null}
            />
          ))}
          {featureModes.flatMap((featureMode) =>
            CATEGORIES.map((routeCategory) => (
              <Route
                key={`${featureMode}-${routeCategory}`}
                path={`/${featureMode}/${routeCategory}`}
                element={null}
              />
            )),
          )}
          {CATEGORIES.map((routeCategory) => (
            <Route
              key={`catalog-${routeCategory}`}
              path={`/catalog/${routeCategory}`}
              element={<CatalogPage category={category} />}
            />
          ))}
          <Route path="/settings" element={<SettingsPage />} />
          {renderPublicLibrary && <Route path="/u/:username" element={null} />}
          {renderPublicLibrary && <Route path="/u/:username/:category" element={null} />}
          {publicLibraries && <Route path="/public-libs" element={null} />}
          {admin && <Route path="/admin/*" element={admin} />}
          <Route path="*" element={<Navigate replace to="/library/anime" />} />
        </Routes>
      </main>
      {mobile && navigation}
    </div>
  );
}
