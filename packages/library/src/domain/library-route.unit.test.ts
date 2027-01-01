import { describe, expect, it } from 'vitest';
import {
  Status,
  EMPTY_LIBRARY_FILTERS,
  LibraryFranchiseFilter,
  LibraryProgressFilter,
  LibrarySort,
  SortDirection,
} from '@filecab/contracts';
import { LibraryMode } from '../models/library-mode';
import { carriedParameters, readLibraryRoute, writeLibraryRoute } from './library-route';

describe('library route', () => {
  it('writes only changed values and reads them back', () => {
    const route = {
      query: 'diaries',
      filters: {
        ...EMPTY_LIBRARY_FILTERS,
        includedStatuses: [Status.Complete, Status.Process],
        excludedGenres: ['provider:smotret:12'],
        ratingFrom: 7,
        yearTo: 2015,
        progress: LibraryProgressFilter.Unknown,
        franchise: LibraryFranchiseFilter.Incomplete,
      },
      sort: LibrarySort.Title,
      order: SortDirection.Asc,
      page: 2,
      size: 12,
    };
    const parameters = writeLibraryRoute(new URLSearchParams('view=list'), route);

    expect(parameters.get('view')).toBe('list');
    expect(readLibraryRoute(parameters)).toEqual(route);
    expect(
      writeLibraryRoute(new URLSearchParams(), readLibraryRoute(new URLSearchParams())).toString(),
    ).toBe('');
  });

  it('keeps Unrated in library category links and removes it on reset', () => {
    const parameters = new URLSearchParams('unrated=1');
    const route = readLibraryRoute(parameters);

    expect(route.filters.unrated).toBe(true);
    expect(writeLibraryRoute(new URLSearchParams(), route).toString()).toBe('unrated=1');
    expect(carriedParameters(parameters, LibraryMode.Library, LibraryMode.Library).toString()).toBe(
      'unrated=1',
    );
    expect(carriedParameters(parameters, LibraryMode.Library, LibraryMode.Catalog).toString()).toBe(
      '',
    );
    expect(
      writeLibraryRoute(parameters, { ...route, filters: EMPTY_LIBRARY_FILTERS }).toString(),
    ).toBe('');
  });

  it('ignores values that are not valid', () => {
    const route = readLibraryRoute(
      new URLSearchParams(
        'status=complete&status=unknown&ratingFrom=11&yearFrom=abc&sort=size&order=up&page=-1&size=0&progress=all&franchise=yes',
      ),
    );

    expect(route).toEqual({
      query: '',
      filters: { ...EMPTY_LIBRARY_FILTERS, includedStatuses: [Status.Complete] },
      sort: LibrarySort.Added,
      order: SortDirection.Desc,
      page: 1,
      size: null,
    });
  });

  it('keeps only the filters that the next screen supports, never the sort, order or page', () => {
    const library = new URLSearchParams(
      'q=diaries&status=complete&genre=drama&yearFrom=2010&sort=title&order=asc&page=2&view=list&size=12',
    );

    expect(carriedParameters(library, LibraryMode.Library, LibraryMode.Catalog).toString()).toBe(
      'q=diaries&view=list&size=12',
    );
    expect(carriedParameters(library, LibraryMode.Library, LibraryMode.Library).toString()).toBe(
      'q=diaries&status=complete&genre=drama&yearFrom=2010&view=list&size=12',
    );

    const catalog = new URLSearchParams('q=diaries&year=2015&format=tv&order=year-desc&page=3');

    expect(carriedParameters(catalog, LibraryMode.Catalog, LibraryMode.Library).toString()).toBe(
      'q=diaries',
    );
    expect(carriedParameters(catalog, LibraryMode.Catalog, LibraryMode.Catalog).toString()).toBe(
      'q=diaries&year=2015&format=tv',
    );
    expect(carriedParameters(catalog, LibraryMode.Catalog, LibraryMode.Settings).toString()).toBe(
      '',
    );
  });

  it('keeps the marking view only inside the marking screen', () => {
    const library = new URLSearchParams('q=a&view=list&progress=unknown');
    const marking = new URLSearchParams('period=1990&view=list&list=skipped');

    expect(carriedParameters(library, LibraryMode.Library, LibraryMode.Library).toString()).toBe(
      'q=a&progress=unknown&view=list',
    );
    expect(carriedParameters(library, LibraryMode.Library, LibraryMode.Mark).toString()).toBe('');
    expect(carriedParameters(marking, LibraryMode.Mark, LibraryMode.Mark).toString()).toBe(
      'period=1990&view=list&list=skipped',
    );
    expect(carriedParameters(marking, LibraryMode.Mark, LibraryMode.Library).toString()).toBe(
      'view=list',
    );
  });
});
