import type { Category, Entry } from '@filecab/contracts';
import { LibrarySort } from '../../models/library-sort';
import type { LibraryNotice } from '../../models/library-notice';

/** Selects the category that the shared library browser shows from the active workspace. */
export interface LibraryBrowserProps {
  category: Category;
  /** Shows these entries read-only, without the workspace and its edit actions. */
  readOnlyEntries?: Entry[];
  /** Replaces the results with a load failure or a sign-in prompt. The controls stay. */
  notice?: LibraryNotice;
  /** Shows skeleton cards in place of the results while the entries load. The controls stay. */
  loading?: boolean;
  /** The name of the search field. The default is "Search your library". */
  searchLabel?: string;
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
}

export const RATING_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export const SORT_ORDER_LABELS = {
  [LibrarySort.Added]: { ascending: 'oldestFirst', descending: 'newestFirst' },
  [LibrarySort.Updated]: { ascending: 'oldestFirst', descending: 'newestFirst' },
  [LibrarySort.Title]: { ascending: 'ascending', descending: 'descending' },
  [LibrarySort.Rating]: { ascending: 'lowestFirst', descending: 'highestFirst' },
  [LibrarySort.Status]: { ascending: 'ascending', descending: 'descending' },
  [LibrarySort.Episodes]: { ascending: 'lowestFirst', descending: 'highestFirst' },
  [LibrarySort.Year]: { ascending: 'oldestFirst', descending: 'newestFirst' },
} as const;
