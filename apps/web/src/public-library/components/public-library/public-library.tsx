import './public-library.scss';

import { useMemo } from 'react';
import type { Category, Entry } from '@filecab/contracts';
import {
  CatalogSkeleton,
  LibraryBrowser,
  LibraryLayout,
  LibraryNoticeKind,
  useTranslation,
} from '@filecab/library';
import { PublicLibraryNotFoundError, usePublicLibrary } from '../../use-public-library';
import type { PublicLibraryProps } from './model-public-library';

/** Shows the read-only public library of a username, without any owner data or actions. */
export function PublicLibrary({ username, category }: PublicLibraryProps) {
  const { t } = useTranslation();
  const library = usePublicLibrary(username);
  // The browser needs entry identities. Positions stand in for the hidden entry UUIDs.
  const entries = useMemo<Entry[]>(
    () =>
      library.data?.entries.map((entry, index) => ({
        ...entry,
        schemaVersion: 1,
        entryId: `public-${index}`,
        catalogId: null,
        comment: '',
        sources: [],
        serverVersion: null,
        deleted: false,
      })) ?? [],
    [library.data],
  );
  const notFound = library.error instanceof PublicLibraryNotFoundError;

  return (
    <section className="public-library" aria-labelledby="public-library-heading">
      {library.isPending && (
        <div role="status" aria-label={t('publicLibraryLoading')}>
          <CatalogSkeleton
            layout={
              new URLSearchParams(window.location.search).get('view') === 'list'
                ? LibraryLayout.List
                : LibraryLayout.Grid
            }
          />
        </div>
      )}
      {notFound && (
        <p className="public-library__message" role="alert">
          {t('publicLibraryNotFound')}
        </p>
      )}
      {(library.data || (library.isError && !notFound)) && (
        <LibraryBrowser
          category={category as Category}
          readOnlyEntries={entries}
          searchLabel={t('publicLibrarySearch', { username: username.toLowerCase() })}
          notice={
            library.data
              ? undefined
              : {
                  kind: LibraryNoticeKind.LoadFailed,
                  onRetry: () => {
                    void library.refetch();
                  },
                }
          }
        />
      )}
    </section>
  );
}
