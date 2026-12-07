import { describe, expect, it } from 'vitest';
import {
  Category,
  Granularity,
  emptySnapshot,
  type CatalogRecord,
  type Entry,
} from '@filecab/contracts';
import { savedCatalogMatch } from './catalog-selection';

const catalog: CatalogRecord = {
  schemaVersion: 1,
  catalogId: 'internal',
  category: Category.Films,
  granularity: Granularity.Film,
  snapshot: {
    ...emptySnapshot(),
    titles: { en: 'Exact title' },
    references: [{ source: 'imdb', id: 'tt001' }],
  },
};

/** Creates a row for catalog identity regressions. */
function row(id: string, overrides: Partial<Entry> = {}) {
  return {
    version: '1',
    entry: {
      schemaVersion: 1,
      entryId: id,
      catalogId: null,
      category: Category.Films,
      userTitle: 'Exact title',
      status: null,
      rating: 0,
      progress: 0,
      comment: '',
      sources: [],
      snapshot: emptySnapshot(),
      createdAt: '',
      updatedAt: '',
      serverVersion: null,
      deleted: false,
      ...overrides,
    } as Entry,
  };
}

describe('catalog selection', () => {
  it('does not promote equal titles or numeric IDs of other sources to identity', () => {
    const manual = row('manual');
    const collision = row('numeric', {
      snapshot: {
        ...emptySnapshot(),
        references: [{ ...catalog.snapshot.references[0]!, source: 'tmdb' }],
      },
    });

    expect(savedCatalogMatch([manual, collision], catalog)).toEqual({ kind: 'none' });
  });

  it('reports category and contradictory-reference conflicts before opening an editor', () => {
    expect(
      savedCatalogMatch(
        [row('saved', { catalogId: catalog.catalogId, category: Category.Tv })],
        catalog,
      ),
    ).toMatchObject({ kind: 'match', categoryConflict: true });
    expect(
      savedCatalogMatch(
        [
          row('saved', {
            catalogId: catalog.catalogId,
            snapshot: {
              ...emptySnapshot(),
              references: [{ ...catalog.snapshot.references[0]!, id: 'tt002' }],
            },
          }),
        ],
        catalog,
      ),
    ).toMatchObject({ kind: 'conflict' });
  });
});
