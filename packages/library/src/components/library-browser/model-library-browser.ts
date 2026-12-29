import { LibrarySort } from '@filecab/contracts';
import type { Category, Entry } from '@filecab/contracts';
import type { LibraryNotice } from '../../models/library-notice';
import type { MessageKey } from '../../models/message-key';
import type { RemoteLibrarySource } from '../../models/remote-library';
import type { LibraryBrowserFeatures } from '../../models/library-browser-features';
import type { ReactNode } from 'react';

/** Selects the category that the shared library browser shows from the active workspace. */
export interface LibraryBrowserProps {
  category: Category;
  /**
   * Shows the server results of this source read-only, without the workspace and its edit
   * actions. Keep the same source for the life of the browser.
   */
  remote?: RemoteLibrarySource;
  /** Replaces the results with a load failure or a sign-in prompt. The controls stay. */
  notice?: LibraryNotice;
  /** Shows skeleton cards in place of the results while the entries load. The controls stay. */
  loading?: boolean;
  /** The name of the search field. The default is "Search your library". */
  searchLabel?: string;
  /** The name of the loading skeletons. The default is "Loading your library". */
  loadingLabel?: string;
  /** The progress and franchise filters of the own website library. Other surfaces give none. */
  features?: LibraryBrowserFeatures;
  /** Replaces the default notice of a library without titles. */
  emptyState?: ReactNode;
}

/** Supplies the saved entries that the browser filters, sorts and paginates. */
export interface LibraryBrowserDatasourceInput {
  category: Category;
  entries: Entry[];
  /** Shows all loaded pages together, for the mobile list. */
  mobile?: boolean;
  /** True when the entries are loaded, so that a missing genre is really missing. */
  ready?: boolean;
  /** The page size options of the desktop layout. The first is the default. */
  pageSizes: number[];
  /** True when the page size options come from the measured result region. */
  pageSizeKnown?: boolean;
  /** Supplies server results in place of the local entries. */
  remote?: RemoteLibrarySource;
  /** Adds the progress and franchise filters of the own website library. */
  features?: LibraryBrowserFeatures;
}

export const RATING_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const SORT_ORDER_LABELS = {
  [LibrarySort.Added]: { ascending: 'oldestFirst', descending: 'newestFirst' },
  [LibrarySort.Updated]: { ascending: 'oldestFirst', descending: 'newestFirst' },
  [LibrarySort.Title]: { ascending: 'ascending', descending: 'descending' },
  [LibrarySort.Rating]: { ascending: 'lowestFirst', descending: 'highestFirst' },
  [LibrarySort.Status]: { ascending: 'ascending', descending: 'descending' },
  [LibrarySort.Year]: { ascending: 'oldestFirst', descending: 'newestFirst' },
} as const;

/** The list columns of the library. A column without a sort key has no sort control. See LIB-05. */
export const LIBRARY_COLUMNS = [
  { key: 'title', label: 'Title', sort: LibrarySort.Title },
  { key: 'year', label: 'year', sort: LibrarySort.Year },
  { key: 'status', label: 'Status', sort: LibrarySort.Status },
  { key: 'episodes', label: 'episodes' },
  { key: 'rating', label: 'Rating', sort: LibrarySort.Rating },
] as const satisfies readonly { key: string; label: MessageKey; sort?: LibrarySort }[];
