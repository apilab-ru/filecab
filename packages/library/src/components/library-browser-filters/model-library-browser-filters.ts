/** Configures the library toolbar: search and the Filters button. */
export interface LibraryBrowserFiltersProps {
  query: string;
  /** The name of the search field. The default is "Search your library". */
  queryLabel?: string;
  /** The number of filter groups that have an effect. */
  activeFilters: number;
  available: boolean;
  onQueryChange: (value: string) => void;
  onOpenFilters: () => void;
}
