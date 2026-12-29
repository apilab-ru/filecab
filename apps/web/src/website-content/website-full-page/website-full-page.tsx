import { lazy, Suspense } from 'react';
import { useMatch } from 'react-router-dom';
import {
  FullPage,
  LibraryBrowser,
  LibraryMode,
  useAuth,
  type FullPageFeature,
} from '@filecab/library';
import { WebsiteLibraryMenu } from '../../library/components/website-library-menu/website-library-menu';
import { ADMIN_PATH } from '../../admin/models/admin-path';
import { PUBLIC_LIBRARIES_PATH } from '../../home/models/home-links';
import { PublicLibraries } from '../../public-library/components/public-libraries/public-libraries';
import { PublicLibrary } from '../../public-library/components/public-library/public-library';
import { usePublicLibrarySummary } from '../../public-library/use-public-library-summary';

// The local library and its storage validators load only for the owner library routes.
const WebsiteLibrary = lazy(() =>
  import('../../library/components/website-library/website-library').then((module) => ({
    default: module.WebsiteLibrary,
  })),
);

// Only operators open the panel, so it loads on demand.
const AdminPage = lazy(() =>
  import('../../admin/components/admin-page/admin-page').then((module) => ({
    default: module.AdminPage,
  })),
);

/** Adds the quick marking screen and the library menu of the own library. */
const QUICK_MARKING_FEATURE: FullPageFeature = {
  screens: [{ mode: LibraryMode.Mark, hidesViewActions: true }],
  renderMenu: ({ mode, category }) => <WebsiteLibraryMenu mode={mode} category={category} />,
};

/** Shows the shared full page with the owner library or a public library. */
export function WebsiteFullPage() {
  const publicRoute = useMatch('/u/:username/*');
  const publicLibrariesRoute = useMatch(PUBLIC_LIBRARIES_PATH);
  const publicCounts = usePublicLibrarySummary(publicRoute?.params.username)?.counts;
  const { account } = useAuth();

  return (
    <FullPage
      feature={QUICK_MARKING_FEATURE}
      homePath="/"
      publicLibrariesPath={PUBLIC_LIBRARIES_PATH}
      publicLibraries={<PublicLibraries />}
      publicCounts={publicCounts}
      adminPath={account?.operator ? ADMIN_PATH : undefined}
      admin={
        <Suspense fallback={null}>
          <AdminPage />
        </Suspense>
      }
      renderLibrary={(category) =>
        // Public pages do not open the local database.
        publicRoute || publicLibrariesRoute ? null : (
          <Suspense fallback={<LibraryBrowser category={category} loading />}>
            <WebsiteLibrary category={category} />
          </Suspense>
        )
      }
      renderPublicLibrary={(username, category) => (
        <PublicLibrary username={username} category={category} />
      )}
    />
  );
}
