import { useTranslation } from 'react-i18next';
import { BrowserFilters } from '../browser-filters/browser-filters';
import { FiltersButton } from '../filters-button/filters-button';
import type { LibraryBrowserFiltersProps } from './model-library-browser-filters';

/** Configures the shared toolbar for the private library: search and Filters. */
export function LibraryBrowserFilters({
  query,
  queryLabel,
  activeFilters,
  available,
  onQueryChange,
  onOpenFilters,
}: LibraryBrowserFiltersProps) {
  const { t } = useTranslation();

  return (
    <BrowserFilters
      query={query}
      queryLabel={queryLabel ?? t('searchLibrary')}
      onQueryChange={onQueryChange}
      disabled={!available}
      filters={[]}
      actions={<FiltersButton active={activeFilters} onOpen={onOpenFilters} />}
    />
  );
}
