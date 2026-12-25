import { startErrorReporting } from '../../src/instrumentation/sentry';
import { PopupPage } from '../../src/popup/pages/popup-page/popup-page';
import { authRepository } from '../../src/auth/auth-repository';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { reactErrorHandler } from '@sentry/react';
import { browser } from 'wxt/browser';
import {
  AuthProvider,
  WorkspaceProvider,
  ApplicationShell,
  Popup,
  RouterMode,
} from '@filecab/library';
import { API_ORIGIN, WEBSITE_ORIGIN } from '../../src/auth/connection';
import { extensionPreferences } from '../../src/models/interface-preferences';
import { DeviceSync } from '../../src/library/components/device-sync/device-sync';
import { activePageTheme } from '../../src/page/page-theme-reader';
import { activePageSelection } from '../../src/page/page-selection-reader';
import '../../styles.scss';

startErrorReporting();

// Read the theme and initial search text before the router starts.
void Promise.all([activePageTheme(), location.hash ? '' : activePageSelection()]).then(
  ([theme, selection]) => {
    if (selection && !location.hash) {
      const query = new URLSearchParams({ q: selection });
      history.replaceState(null, '', `#/search/anime?${query}`);
    }

    createRoot(document.getElementById('root')!, {
      onUncaughtError: reactErrorHandler(),
      onCaughtError: reactErrorHandler(),
      onRecoverableError: reactErrorHandler(),
    }).render(
      <StrictMode>
        <AuthProvider repository={authRepository}>
          <ApplicationShell
            storage={extensionPreferences}
            theme={theme ?? undefined}
            routerMode={RouterMode.Hash}
            iconsBaseUrl={new URL('.', browser.runtime.getURL('/icons/library.svg')).href}
          >
            <WorkspaceProvider origin={API_ORIGIN} fullScreenEditor>
              <Popup
                iconUrl={browser.runtime.getURL('/wish-list-icon.png')}
                fullPageUrl={browser.runtime.getURL('/full-page.html')}
                websiteHost={new URL(WEBSITE_ORIGIN).host}
                page={<PopupPage />}
              >
                <DeviceSync />
              </Popup>
            </WorkspaceProvider>
          </ApplicationShell>
        </AuthProvider>
      </StrictMode>,
    );
  },
);
