import type { CatalogProvider, Locale } from '@filecab/contracts';

/** Identifies the provider genre list to refresh. */
export interface GenreRefreshTarget {
  provider: CatalogProvider;
  locale: Locale;
}
