import { authRepository } from './auth/auth-repository';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AuthProvider,
  ApplicationShell,
  RouterMode,
  WorkspaceProvider,
  websitePreferences,
} from '@filecab/library';
import { QueryClientProvider } from '@tanstack/react-query';
import { API_ORIGIN, queryClient } from './auth/session';
import './styles.scss';
import { WebsiteContent } from './website-content/website-content';

// Version 2
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider repository={authRepository}>
        <ApplicationShell storage={websitePreferences} routerMode={RouterMode.Browser}>
          <WorkspaceProvider origin={API_ORIGIN}>
            <WebsiteContent />
          </WorkspaceProvider>
        </ApplicationShell>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
