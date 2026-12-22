import { lazy, Suspense } from 'react';
import { useMatch } from 'react-router-dom';
import { FullPage, LibraryBrowser } from '@filecab/library';
import { HomePage } from '../../home/components/home-page/home-page';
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

/** Shows the home page at the website root and the shared full page on every other route. */
export function WebsitePages() {
  const home = useMatch('/');
  const publicRoute = useMatch('/u/:username/*');
  const publicLibrariesRoute = useMatch(PUBLIC_LIBRARIES_PATH);
  const publicCounts = usePublicLibrarySummary(
    home ? undefined : publicRoute?.params.username,
  )?.counts;

  if (home) return <HomePage />;

  return (
    <FullPage
      homePath="/"
      publicLibrariesPath={PUBLIC_LIBRARIES_PATH}
      publicLibraries={<PublicLibraries />}
      publicCounts={publicCounts}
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
