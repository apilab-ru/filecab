import { useMemo } from 'react';
import { useMatch } from 'react-router-dom';
import { FullPage, categoryCounts } from '@filecab/library';
import { HomePage } from '../home/components/home-page/home-page';
import { PUBLIC_LIBRARIES_PATH } from '../home/models/home-links';
import { OnlineLibrary } from '../online-library/components/online-library/online-library';
import { PublicLibraries } from '../public-library/components/public-libraries/public-libraries';
import { PublicLibrary } from '../public-library/components/public-library/public-library';
import { usePublicLibrary } from '../public-library/use-public-library';

/** Shows the home page at the website root and the shared full page on every other route. */
export function WebsiteContent() {
  const home = useMatch('/');
  const publicRoute = useMatch('/u/:username/*');
  const publicLibrary = usePublicLibrary(home ? undefined : publicRoute?.params.username);
  const publicCounts = useMemo(
    () => (publicLibrary.data ? categoryCounts(publicLibrary.data.entries) : undefined),
    [publicLibrary.data],
  );

  if (home) return <HomePage />;

  return (
    <FullPage
      homePath="/"
      publicLibrariesPath={PUBLIC_LIBRARIES_PATH}
      publicLibraries={<PublicLibraries />}
      publicCounts={publicCounts}
      renderLibrary={(category) => <OnlineLibrary category={category} />}
      renderPublicLibrary={(username, category) => (
        <PublicLibrary username={username} category={category} />
      )}
    />
  );
}
