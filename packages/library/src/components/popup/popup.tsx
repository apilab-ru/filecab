import { Navigate, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { LibraryMode } from '../../models/library-mode';
import { LibraryPage } from '../../pages/library-page/library-page';
import { PopupSearchPage } from '../../pages/popup-search-page/popup-search-page';
import { SettingsPage } from '../../pages/settings-page/settings-page';
import { PopupLayout } from '../popup-layout/popup-layout';
import type { PopupProps } from './model-popup';

/** Connects the popup layout to the routes while retaining the background data adapter. */
export function Popup({ fullPageUrl, iconUrl, page, children }: PopupProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useMatch('/:mode/:category/*')?.params;
  const mode = (useMatch('/:mode/*')?.params.mode as LibraryMode | undefined) ?? LibraryMode.Page;
  // Page and Search keep the category and the title text (`q`) when the user switches.
  const category = params?.category ?? 'anime';

  return (
    <PopupLayout
      mode={mode}
      iconUrl={iconUrl}
      fullPageUrl={fullPageUrl}
      onModeChange={(next) =>
        navigate({ pathname: `/${next}/${category}`, search: location.search })
      }
      onSettings={() => navigate('/settings')}
      onBack={() => navigate('/page/anime')}
    >
      <LibraryPage hidden>{children}</LibraryPage>
      <Routes>
        <Route path="/page/:category" element={page} />
        <Route path="/search/:category" element={<PopupSearchPage />} />
        <Route
          path="/settings"
          element={
            <SettingsPage popup restoreUrl={fullPageUrl ? `${fullPageUrl}#/settings` : undefined} />
          }
        />
        <Route path="*" element={<Navigate replace to="/page/anime" />} />
      </Routes>
    </PopupLayout>
  );
}
