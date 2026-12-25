import {
  Category,
  CatalogProvider,
  Format,
  Locale,
  type CatalogSearchRequest,
} from '@filecab/contracts';
import { beforeEach, expect, test, vi } from 'vitest';
import { CatalogSearchService, type CatalogSearchAdapter } from '../catalog/catalog-search.service';
import type { PrismaClient } from '../generated/prisma/client';
import { LocalCatalogSearchService } from './local-catalog-search.service';

const providerSearch = vi.fn<CatalogSearchAdapter['search']>();

/** A database without catalog items, so each first page uses the fallback. */
const emptyDatabase = {
  $queryRaw: async () => [{ value: 'zumbowing' }],
  $transaction: async () => [[], [{ total: 0, items: [] }]],
} as unknown as PrismaClient;

/** Creates the default anime provider with the filters that it advertises. */
function smotretAdapter(filters: string[], searchFilters?: string[]): CatalogSearchAdapter {
  return {
    schemaVersion: 1,
    capability: {
      provider: CatalogProvider.Smotret,
      categories: [Category.Anime],
      operations: ['search'],
      filters,
      ...(searchFilters ? { searchFilters } : {}),
      ordering: [],
      referenceSources: [],
      languages: [Locale.Ru],
    },
    search: providerSearch,
  };
}

/** Runs a search with filters and an order that finds nothing in the local catalog. */
function search(
  adapter: CatalogSearchAdapter,
  filters: CatalogSearchRequest['filters'],
  order?: string,
) {
  return new LocalCatalogSearchService(emptyDatabase, new CatalogSearchService([adapter])).search({
    category: Category.Anime,
    query: 'zumbowing',
    locale: Locale.Ru,
    page: 1,
    pageSize: 20,
    filters,
    order,
  });
}

beforeEach(() => {
  providerSearch.mockReset().mockImplementation(async (request) => ({
    schemaVersion: 1,
    locale: request.locale,
    page: 1,
    results: [],
    hasMore: false,
  }));
});

test('the fallback sends equal year bounds as the year filter of the provider', async () => {
  await search(smotretAdapter(['year', 'type']), { yearFrom: 2020, yearTo: 2020 });

  expect(providerSearch).toHaveBeenCalledTimes(1);
  expect(providerSearch.mock.calls[0]![0].filters).toEqual({ year: 2020 });
});

test.each([
  ['a range', smotretAdapter(['year']), { yearFrom: 2019, yearTo: 2020 }],
  ['an open range', smotretAdapter(['year']), { yearFrom: 2020 }],
  [
    'another unsupported filter',
    smotretAdapter(['year']),
    { yearFrom: 2020, yearTo: 2020, format: Format.Tv },
  ],
  ['a year without provider support', smotretAdapter([]), { yearFrom: 2020, yearTo: 2020 }],
  [
    'a year that the provider supports only without a query',
    smotretAdapter(['year'], []),
    { yearFrom: 2020, yearTo: 2020 },
  ],
])('%s keeps the empty local result', async (_case, adapter, filters) => {
  expect(await search(adapter, filters)).toMatchObject({ results: [], total: 0, hasMore: false });
  expect(providerSearch).not.toHaveBeenCalled();
});

test('the fallback of a sorted search leaves out an order that the provider does not have', async () => {
  await search(smotretAdapter([]), undefined, 'title-asc');

  expect(providerSearch).toHaveBeenCalledTimes(1);
  expect(providerSearch.mock.calls[0]![0].order).toBeUndefined();
});
