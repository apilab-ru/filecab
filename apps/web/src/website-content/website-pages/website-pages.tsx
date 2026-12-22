import { lazy, Suspense } from 'react';
import { useMatch } from 'react-router-dom';
import { HomePage } from '../../home/components/home-page/home-page';

// The full page and the libraries load only outside the home page, so the home page loads less code.
const WebsiteFullPage = lazy(() =>
  import('../website-full-page/website-full-page').then((module) => ({
    default: module.WebsiteFullPage,
  })),
);

/** Shows the home page at the website root and the shared full page on every other route. */
export function WebsitePages() {
  const home = useMatch('/');

  if (home) return <HomePage />;

  return (
    <Suspense fallback={null}>
      <WebsiteFullPage />
    </Suspense>
  );
}
