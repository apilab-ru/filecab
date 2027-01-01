import { Category } from '@filecab/contracts';

/**
 * The filters that the own library of the website adds to the library browser. The website builds
 * this object once and gives it to its browser. Other surfaces give none.
 */
export interface LibraryBrowserFeatures {
  /**
   * The features also apply to a remote library. The website sets false: a public library has
   * no progress or franchise filters.
   */
  remoteLibraries: boolean;
  /** Offers the Progress filter in the categories that have it. */
  progressFilter: boolean;
  /**
   * The entries of the franchises that miss a released title. Null hides the Franchises filter,
   * for example for a guest or while the franchises load.
   */
  incompleteEntryIds: ReadonlySet<string> | null;
  /** Tells the website that the filter panel opened, so that it can load the franchises. */
  onFilterPanelOpen?: () => void;
}

/** The additional filters that a browser offers. */
export interface OfferedLibraryFilters {
  unrated: boolean;
  progress: boolean;
  franchise: boolean;
}

/** The categories of the progress and franchise filters. */
export const LIBRARY_EXTRA_FILTER_CATEGORIES: Record<'progress' | 'franchise', Category[]> = {
  progress: [Category.Anime, Category.Tv],
  franchise: [Category.Anime, Category.Films],
};
