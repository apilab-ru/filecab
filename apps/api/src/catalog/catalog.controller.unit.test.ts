import {
  Category,
  Granularity,
  Locale,
  emptySnapshot,
  type CatalogRecord,
} from '@filecab/contracts';
import { expect, test } from 'vitest';
import type { AuthService } from '../auth/auth.service';
import type { LocalCatalogSearchService } from '../catalog-search/local-catalog-search.service';
import { CatalogController } from './catalog.controller';
import type { CatalogGenreService } from './catalog-genre.service';
import type { CatalogSearchService } from './catalog-search.service';

const record: CatalogRecord = {
  schemaVersion: 1,
  catalogId: 'catalog-1',
  category: Category.Anime,
  granularity: Granularity.Series,
  snapshot: { ...emptySnapshot(), titles: { ru: 'Эльф не может сидеть на диете' } },
  alternativeTitles: ['Эльф не может похудеть'],
};

/** Creates the controller with search services that return the record with other names. */
function controller(): CatalogController {
  const local = {
    search: async () => ({
      schemaVersion: 1,
      locale: Locale.Ru,
      page: 1,
      results: [record],
      hasMore: false,
    }),
  } as unknown as LocalCatalogSearchService;
  const catalog = {
    resolveReference: async () => record,
    details: async () => record,
  } as unknown as CatalogSearchService;

  return new CatalogController({} as AuthService, catalog, {} as CatalogGenreService, local);
}

test('catalog responses do not include the other names that only the server uses', async () => {
  const api = controller();
  const query = { locale: Locale.Ru };
  const search = await api.search({
    category: Category.Anime,
    query: 'Эльф',
    locale: Locale.Ru,
    page: 1,
    pageSize: 10,
  } as Parameters<CatalogController['search']>[0]);

  expect(search.results).toHaveLength(1);
  expect(search.results[0]).not.toHaveProperty('alternativeTitles');
  expect(search.results[0]!.snapshot.titles).toEqual(record.snapshot.titles);
  expect(await api.providerDetails('smotret', '1', query)).not.toHaveProperty('alternativeTitles');
  expect(await api.providerItem('smotret', '1', query)).not.toHaveProperty('alternativeTitles');
});
