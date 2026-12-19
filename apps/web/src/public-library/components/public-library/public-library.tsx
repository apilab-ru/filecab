import './public-library.scss';

import { useMemo } from 'react';
import { LibraryBrowser, useTranslation } from '@filecab/library';
import { publicLibrarySource } from '../../public-library-source';
import { usePublicLibrarySummary } from '../../use-public-library-summary';
import type { PublicLibraryProps } from './model-public-library';

/**
 * Shows the read-only public library of a username, without any owner data or actions. The server
 * searches, filters, sorts and paginates it.
 */
export function PublicLibrary({ username, category }: PublicLibraryProps) {
  const { t } = useTranslation();
  const source = useMemo(() => publicLibrarySource(username), [username]);
  const summary = usePublicLibrarySummary(username);

  return (
    <section className="public-library" aria-labelledby="public-library-heading">
      {summary?.notFound ? (
        <p className="public-library__message" role="alert">
          {t('publicLibraryNotFound')}
        </p>
      ) : (
        <LibraryBrowser
          key={username.toLowerCase()}
          category={category}
          remote={source}
          searchLabel={t('publicLibrarySearch', { username: username.toLowerCase() })}
          loadingLabel={t('publicLibraryLoading')}
        />
      )}
    </section>
  );
}
