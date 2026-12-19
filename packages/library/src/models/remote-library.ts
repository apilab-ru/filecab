import type { Category, Entry, LibraryFilters, LibraryQuery } from '@filecab/contracts';

/** Requests the server results that a library browser shows. */
export interface RemoteLibraryRequest extends LibraryQuery {
  category: Category;
  /** Mobile lists start at page one and append pages on demand. */
  mobile: boolean;
  /**
   * False while the page size is a first guess before the result region is measured. Do not
   * request results then, so that the first request has the final page size.
   */
  ready: boolean;
}

/** Requests the number of matches of the draft filters in the open filter panel. */
export interface RemoteLibraryCountRequest {
  category: Category;
  query: string;
  /** The draft filters, or null when the filter panel is closed. */
  filters: LibraryFilters | null;
}

/** The server results of a library browser. */
export interface RemoteLibraryResults {
  /** The entries of the page. In the mobile list, the entries of the pages from 1 to `page`. */
  entries: Entry[];
  /** The number of matches before pagination. */
  total: number;
  /** The returned page. */
  page: number;
  /** The number of pages, at least 1. */
  pages: number;
  /** The genre keys of the category before search and filters. Null while they are not known. */
  genres: string[] | null;
  /** True when the category has no titles before search and filters. */
  empty: boolean;
  /** True while no results of the request are available. */
  loading: boolean;
  /** A search or page request is in progress. */
  pending: boolean;
  /** Requests the next mobile page after the current page loads. */
  loadMore: () => void;
  /** True when the results could not load. */
  failed: boolean;
  /** Requests the results again after a failure. */
  retry: () => void;
}

/**
 * Supplies the server results of a read-only library, for example a public library. The browser
 * calls both functions as React hooks on each render.
 */
export interface RemoteLibrarySource {
  useResults: (request: RemoteLibraryRequest) => RemoteLibraryResults;
  /** Counts the matches of the draft filters. Null while the count loads or with no draft. */
  useCount: (request: RemoteLibraryCountRequest) => number | null;
}
