import { Popup } from '../../src/popup/components/popup/popup';
import { authRepository } from '../../src/auth/auth-repository';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { browser } from 'wxt/browser';
import { AuthProvider, WorkspaceProvider, ApplicationShell, RouterMode } from '@filecab/library';
import { API_ORIGIN } from '../../src/auth/connection';
import { extensionPreferences } from '../../src/models/interface-preferences';
import { DeviceSync } from '../../src/library/components/device-sync/device-sync';
import '../../styles.scss';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider repository={authRepository}>
      <ApplicationShell
        storage={extensionPreferences}
        routerMode={RouterMode.Hash}
        iconsBaseUrl={new URL('.', browser.runtime.getURL('/icons/library.svg')).href}
      >
        <WorkspaceProvider origin={API_ORIGIN} fullScreenEditor>
          <Popup
            iconUrl={browser.runtime.getURL('/wish-list-icon.png')}
            fullPageUrl={browser.runtime.getURL('/full-page.html')}
          >
            <DeviceSync />
          </Popup>
        </WorkspaceProvider>
      </ApplicationShell>
    </AuthProvider>
  </StrictMode>,
);
