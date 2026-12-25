import { Navigate, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/use-auth';
import { useFirstRun } from '../../hooks/use-first-run';
import { LibraryMode } from '../../models/library-mode';
import { LibraryPage } from '../../pages/library-page/library-page';
import { PopupSearchPage } from '../../pages/popup-search-page/popup-search-page';
import { AccountSlot } from '../account-slot/account-slot';
import { PopupAccountStrip } from '../popup-account-strip/popup-account-strip';
import { PopupAuthError } from '../popup-auth-error/popup-auth-error';
import { PopupLayout } from '../popup-layout/popup-layout';
import { PopupWelcome } from '../popup-welcome/popup-welcome';
import type { PopupProps } from './model-popup';

/** Connects the popup layout to the routes while retaining the background data adapter. */
export function Popup({ fullPageUrl, iconUrl, websiteHost, page, children }: PopupProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useMatch('/:mode/:category/*')?.params;
  const mode = (useMatch('/:mode/*')?.params.mode as LibraryMode | undefined) ?? LibraryMode.Page;
  // Page and Search keep the category and the title text (`q`) when the user switches.
  const category = params?.category ?? 'anime';
  const { busy, signIn } = useAuth();
  const welcome = useFirstRun();

  return (
    <PopupLayout
      mode={mode}
      iconUrl={iconUrl}
      fullPageUrl={fullPageUrl}
      onModeChange={(next) =>
        navigate({ pathname: `/${next}/${category}`, search: location.search })
      }
      account={<AccountSlot />}
      brandOnly={welcome.shown}
    >
      <LibraryPage hidden>{children}</LibraryPage>
      <PopupAuthError />
      {welcome.shown ? (
        <PopupWelcome
          websiteHost={websiteHost}
          busy={busy}
          onContinue={() => void signIn()}
          onSkip={() => {
            welcome.close();

            if (mode !== LibraryMode.Search || !new URLSearchParams(location.search).get('q'))
              navigate(`/page/${category}`);
          }}
        />
      ) : (
        <>
          <PopupAccountStrip />
          <Routes>
            <Route path="/page/:category" element={page} />
            <Route path="/search/:category" element={<PopupSearchPage />} />
            <Route path="*" element={<Navigate replace to="/page/anime" />} />
          </Routes>
        </>
      )}
    </PopupLayout>
  );
}
