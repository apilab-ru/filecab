import { useContext, useEffect } from 'react';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useTranslation } from 'react-i18next';
import {
  filterLibraryEntries,
  libraryGenres,
  libraryPageBounds,
  sortLibraryEntries,
  type LibraryFilters,
  type LibrarySort,
  type SortDirection,
} from '@filecab/contracts';
import { useSearchParams } from 'react-router-dom';
import { LibraryLayout } from '../../models/library-layout';
import { LibraryPageActiveContext } from '../../models/library-page-context';
import { MOBILE_BATCH_SIZE } from '../../models/mobile-layout';
import type { RemoteLibraryResults } from '../../models/remote-library';
import { readLibraryRoute, writeLibraryRoute, type LibraryRoute } from '../../domain/library-route';
import type { LibraryBrowserDatasourceInput } from './model-library-browser';
import { selectPageSize } from '../../domain/page-size';

/** Gives no server results, for a local library. */
function useNoResults(): RemoteLibraryResults | null {
  return null;
}

/**
 * Keeps browser filters in the URL and derives the visible, sorted and paginated entries. Local
 * entries are filtered here. A remote source supplies its server results for the same URL. The
 * mobile layout shows the first pages together and loads the next one at the end of the list.
 */
export function useLibraryBrowserDatasource({
  entries,
  category,
  mobile = false,
  ready = true,
  pageSizes,
  pageSizeKnown = true,
  remote,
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

  const pageSize = selectPageSize(pageSizes, route.size).size;
  const size = mobile ? MOBILE_BATCH_SIZE : pageSize;
  // A browser keeps its source, so the same hook runs on each render.
  const useResults = remote?.useResults ?? useNoResults;
  const results = useResults({
    category,
    query,
    filters,
    sort,
    order,
    page,
    size,
    locale,
    mobile,
    // The mobile list has a fixed batch size. The desktop page size needs the measured region.
    ready: mobile || pageSizeKnown,
  });

  const rows = remote
    ? []
    : entries.filter((entry) => !entry.deleted && entry.category === category);
  /** Counts the local matches of the draft filters of the filter panel. */
  const countFor = (next: LibraryFilters) => filterLibraryEntries(rows, query, next, locale).length;
  const matches = remote
    ? []
    : sortLibraryEntries(filterLibraryEntries(rows, query, filters, locale), sort, order, locale);
  const local = libraryPageBounds(matches.length, page, size);
  const total = results ? results.total : matches.length;
  const current = results ? results.page : local.page;
  const pages = results ? results.pages : local.pages;
  const start = (current - 1) * size;
  let displayed = results?.entries ?? matches.slice(local.start, local.start + size);

  if (!results && mobile) displayed = matches.slice(0, current * size);

  const genres = results ? (results.genres ?? []) : libraryGenres(rows);
  // Remote genres are known when the server returns them. Local genres are known when the entries are.
  const genresKnown = results ? results.genres !== null : ready;

  // A genre that no title of the category has stays from another category. Remove it from the URL.
  const unknownGenres = [...filters.includedGenres, ...filters.excludedGenres].filter(
    (genre) => !genres.includes(genre),
  );

  useEffect(() => {
    if (!active || !genresKnown || !unknownGenres.length) return;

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
  }, [active, genresKnown, unknownGenres.join('\n')]);

  // The requested URL page cannot cause a mobile download. Reflect the last loaded page.
  useEffect(() => {
    if (
      !mobile ||
      !results ||
      !active ||
      results.pending ||
      results.failed ||
      page === current ||
      unknownGenres.length
    )
      return;

    update({ page: current });
  }, [mobile, active, results?.pending, results?.failed, page, current, unknownGenres.length]);

  return {
    countFor,
    current,
    displayed,
    /** True when the category has no titles before search and filters. */
    empty: results ? results.empty : rows.length === 0,
    filters,
    genres,
    // The mobile list loads the next page when its end becomes visible.
    hasMore: current < pages,
    layout,
    loadMore: results?.loadMore ?? (() => update({ page: current + 1 })),
    order,
    pages,
    pageSize,
    pageSizes,
    query,
    results,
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
    total,
  };
}
