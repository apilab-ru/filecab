import { useMatch } from 'react-router-dom';
import { FullPage } from '@filecab/library';
import { HomePage } from '../home/components/home-page/home-page';
import { OnlineLibrary } from '../online-library/components/online-library/online-library';
import { PublicLibrary } from '../public-library/components/public-library/public-library';

/** Shows the home page at the website root and the shared full page on every other route. */
export function WebsiteContent() {
  const home = useMatch('/');

  if (home) return <HomePage />;

  return (
    <FullPage
      renderLibrary={(category) => <OnlineLibrary category={category} />}
      renderPublicLibrary={(username, category) => (
        <PublicLibrary username={username} category={category} />
      )}
    />
  );
}
