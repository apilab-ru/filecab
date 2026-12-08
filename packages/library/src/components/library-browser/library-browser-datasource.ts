import { useContext, useEffect } from 'react';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useTranslation } from 'react-i18next';
import { entryTitleFor, snapshotTitles } from '@filecab/contracts';
import { useSearchParams } from 'react-router-dom';
import { LibraryLayout } from '../../models/library-layout';
import type { LibraryFilters } from '../../models/library-filters';
import { LibraryPageActiveContext } from '../../models/library-page-context';
import { MOBILE_BATCH_SIZE } from '../../models/mobile-layout';
import { matchesLibraryFilters } from '../../domain/library-filters';
import { readLibraryRoute, writeLibraryRoute, type LibraryRoute } from '../../domain/library-route';
import { LibrarySort } from '../../models/library-sort';
import { SortDirection } from '../../models/sort-direction';
import type { LibraryBrowserDatasourceInput } from './model-library-browser';
import { selectPageSize } from '../../domain/page-size';

/**
 * Keeps browser filters in the URL and derives the visible, sorted and paginated entries. The
 * mobile layout shows the first pages together and loads the next one at the end of the list.
 */
export function useLibraryBrowserDatasource({
  entries,
  category,
  mobile = false,
  ready = true,
  pageSizes,
}: LibraryBrowserDatasourceInput) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const active = useContext(LibraryPageActiveContext);
  const [parameters, setParameters] = useSearchParams();
  const route = readLibraryRoute(parameters);
  const { query, filters, sort, order, page } = route;
  /** Writes the changed route values. A change of anything but the page returns to page one. */
  const update = (change: Partial<LibraryRoute>) =>
    setParameters(writeLibraryRoute(parameters, { ...route, page: 1, ...change }), {
      replace: true,
    });
  const layout = parameters.get('view') === 'list' ? LibraryLayout.List : LibraryLayout.Grid;
  const setLayout = (value: LibraryLayout) => {
    const next = new URLSearchParams(parameters);
    next.set('view', value);
    setParameters(next, { replace: true });
  };

  const rows = entries.filter((entry) => !entry.deleted && entry.category === category);
  const genres = [...new Set(rows.flatMap((entry) => entry.snapshot.genres))];
  /** Applies the text search and the given filters. The filter panel counts its draft with it. */
  const filterRows = (next: LibraryFilters) =>
    rows.filter((entry) => {
      const texts = [entry.userTitle, entry.comment, ...snapshotTitles(entry.snapshot)];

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
        entryTitleFor(a, locale, '').text,
        entryTitleFor(b, locale, '').text,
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

  const pageSize = selectPageSize(pageSizes, route.size).size;
  const size = mobile ? MOBILE_BATCH_SIZE : pageSize;
  const pages = Math.max(1, Math.ceil(matches.length / size));
  const current = Math.min(page, pages);
  const start = mobile ? 0 : (current - 1) * size;
  const displayed = matches.slice(start, current * size);

  // A genre that no title of the category has stays from another category. Remove it from the URL.
  const unknownGenres = [...filters.includedGenres, ...filters.excludedGenres].filter(
    (genre) => !genres.includes(genre),
  );

  useEffect(() => {
    if (!active || !ready || !unknownGenres.length) return;

    const known = (list: string[]) => list.filter((genre) => genres.includes(genre));

    setParameters(
      writeLibraryRoute(parameters, {
        ...route,
        filters: {
          ...filters,
          includedGenres: known(filters.includedGenres),
          excludedGenres: known(filters.excludedGenres),
        },
      }),
      { replace: true },
    );
  }, [active, ready, unknownGenres.join('\n')]);

  return {
    countFor: (next: LibraryFilters) => filterRows(next).length,
    current,
    displayed,
    filters,
    genres,
    // The mobile list loads the next page when its end becomes visible.
    hasMore: current < pages,
    layout,
    loadMore: () => update({ page: current + 1 }),
    matches,
    order,
    pages,
    pageSize,
    pageSizes,
    query,
    rows,
    // A click on a card genre shows only the titles of that genre.
    setGenre: (genre: string) =>
      update({ filters: { ...filters, includedGenres: [genre], excludedGenres: [] } }),
    setLayout,
    setOrder: (value: SortDirection) => update({ order: value }),
    setPage: (value: number) => update({ page: value }),
    // The first option is the default, so the URL omits it.
    setPageSize: (value: number) => update({ size: value === pageSizes[0] ? null : value }),
    setQuery: (value: string) => update({ query: value }),
    setSort: (value: LibrarySort) => update({ sort: value }),
    /** Applies the filter panel in one URL change, so that the values do not replace each other. */
    setView: (value: Pick<LibraryRoute, 'filters' | 'sort' | 'order'>) => update(value),
    sort,
    start,
    t,
  };
}
