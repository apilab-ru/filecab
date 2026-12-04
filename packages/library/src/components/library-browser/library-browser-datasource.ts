import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useTranslation } from 'react-i18next';
import { titleFor } from '@filecab/contracts';
import { useLocalStore } from '../../hooks/use-local-store';
import { useSearchParams } from 'react-router-dom';
import { LibraryLayout } from '../../models/library-layout';
import { EMPTY_LIBRARY_FILTERS, type LibraryFilters } from '../../models/library-filters';
import { MOBILE_BATCH_SIZE } from '../../models/mobile-layout';
import { matchesLibraryFilters } from '../../domain/library-filters';
import { LibrarySort } from '../../models/library-sort';
import { SortDirection } from '../../models/sort-direction';
import type { LibraryBrowserDatasourceInput } from './model-library-browser';
import { PAGE_SIZE } from './model-library-browser';

/**
 * Owns browser filters and derives the visible, sorted and paginated entries. The mobile layout
 * shows the first pages together and loads the next one at the end of the list.
 */
export function useLibraryBrowserDatasource({
  entries,
  category,
  mobile = false,
}: LibraryBrowserDatasourceInput) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const [
    { query, filters, sort, order, page },
    { query: setQuery, filters: setFilters, sort: setSort, order: setOrder, page: setPage },
  ] = useLocalStore(() => ({
    query: '',
    filters: EMPTY_LIBRARY_FILTERS as LibraryFilters,
    sort: LibrarySort.Added,
    order: SortDirection.Desc,
    page: 1,
  }));

  const [parameters, setParameters] = useSearchParams();
  const layout = parameters.get('view') === 'list' ? LibraryLayout.List : LibraryLayout.Grid;
  const setLayout = (value: LibraryLayout) => {
    const next = new URLSearchParams(parameters);
    next.set('view', value);
    setParameters(next, { replace: true });
  };

  const rows = entries.filter((entry) => !entry.deleted && entry.category === category);
  const genres = [
    ...new Map(
      rows.flatMap((entry) => entry.snapshot.genres).map((item) => [item.genreId, item]),
    ).values(),
  ];
  /** Applies the text search and the given filters. The filter panel counts its draft with it. */
  const filterRows = (next: LibraryFilters) =>
    rows.filter((entry) => {
      const texts = [
        entry.userTitle,
        entry.comment,
        entry.snapshot.originalTitle?.text ?? '',
        ...entry.snapshot.titles.map((title) => title.text),
      ];

      return (
        matchesLibraryFilters(entry, next) &&
        (!query ||
          texts.some((text) =>
            text.toLocaleLowerCase(locale).includes(query.toLocaleLowerCase(locale)),
          ))
      );
    });
  const matches = filterRows(filters);
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  matches.sort((a, b) => {
    let result = 0;

    if (sort === LibrarySort.Title)
      result = collator.compare(
        titleFor(a.snapshot, locale, '', a.userTitle).text,
        titleFor(b.snapshot, locale, '', b.userTitle).text,
      );
    else if (sort === LibrarySort.Rating) result = a.rating - b.rating;
    else if (sort === LibrarySort.Year)
      result = (a.snapshot.year ?? -Infinity) - (b.snapshot.year ?? -Infinity);
    else if (sort === LibrarySort.Status)
      result = collator.compare(a.status ? t(a.status) : '', b.status ? t(b.status) : '');
    else if (sort === LibrarySort.Episodes)
      result = (a.snapshot.episodeCount ?? -1) - (b.snapshot.episodeCount ?? -1);
    else if (sort === LibrarySort.Added) result = a.createdAt.localeCompare(b.createdAt);
    else result = a.updatedAt.localeCompare(b.updatedAt);

    return result * (order === SortDirection.Asc ? 1 : -1) || a.entryId.localeCompare(b.entryId);
  });

  const size = mobile ? MOBILE_BATCH_SIZE : PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(matches.length / size));
  const current = Math.min(page, pages);
  const start = mobile ? 0 : (current - 1) * size;
  const displayed = matches.slice(start, current * size);

  const changeFilter = (action: () => void) => {
    action();
    setPage(1);
  };

  return {
    countFor: (next: LibraryFilters) => filterRows(next).length,
    current,
    displayed,
    filters,
    genres,
    // The mobile list loads the next page when its end becomes visible.
    hasMore: current < pages,
    layout,
    loadMore: () => setPage(current + 1),
    matches,
    order,
    pages,
    query,
    rows,
    setFilters: (value: LibraryFilters) => changeFilter(() => setFilters(value)),
    // A click on a card genre shows only the titles of that genre.
    setGenre: (genreId: string) =>
      changeFilter(() => setFilters({ ...filters, includedGenres: [genreId], excludedGenres: [] })),
    setLayout,
    setOrder: (value: SortDirection) => changeFilter(() => setOrder(value)),
    setPage,
    setQuery: (value: string) => changeFilter(() => setQuery(value)),
    setSort: (value: LibrarySort) => changeFilter(() => setSort(value)),
    sort,
    start,
    t,
  };
}
