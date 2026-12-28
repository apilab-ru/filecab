import {
  CatalogMatchJobState,
  CatalogMatchOutcome,
  Category,
  Granularity,
  emptySnapshot,
  type CatalogRecord,
  type CatalogSearchRequest,
  type ProviderReference,
} from '@filecab/contracts';
import { describe, expect, test, vi } from 'vitest';
import type { CatalogSearchService } from '../catalog/catalog-search.service';
import type { PrismaClient } from '../generated/prisma/client';
import type { LibraryMutationService } from '../library/mutation.service';
import { CatalogMatchRunner } from './catalog-match-runner';

const TITLE = 'Fixture';

const IMDB = { source: 'imdb', id: 'tt0000001' };

const KINOPOISK = { source: 'kinopoisk', id: '1' };

/** A catalog item that a search or a reference finds. */
function catalogRecord(catalogId: string, category = Category.Films): CatalogRecord {
  return {
    schemaVersion: 1,
    catalogId,
    category,
    granularity: Granularity.Film,
    snapshot: { ...emptySnapshot(), titles: { en: TITLE } },
  };
}

/** Describes one job with one film entry. */
interface Fixture {
  jobProvider: string;
  enabled: string[];
  references?: ProviderReference[];
  /** Catalog items by the source of their stored reference. */
  stored?: Record<string, CatalogRecord>;
}

/** Runs the job and returns its counts, the linked item and the provider calls. */
async function run({ jobProvider, enabled, references = [], stored = {} }: Fixture) {
  let counts: Partial<Record<CatalogMatchOutcome, number>> = {};
  let claimed = false;
  const entry = {
    entryId: 'entry',
    category: Category.Films,
    catalogId: null,
    deleted: false,
    serverVersion: '1',
    userTitle: TITLE,
    snapshot: { ...emptySnapshot(), references },
  };
  const database = {
    $queryRaw: async () => (claimed ? [] : ((claimed = true), [{ id: 'job' }])),
    $executeRaw: async () => 1,
    catalogMatchJob: {
      findUniqueOrThrow: async () => ({
        ownerId: 'owner',
        provider: jobProvider,
        entryIds: ['entry'],
        cursor: 0,
        counts: {},
        items: [],
        pauses: 0,
        enqueuedAt: new Date(),
      }),
      findUnique: async () => ({ state: CatalogMatchJobState.Running }),
      updateMany: async ({ data }: { data: { counts: typeof counts } }) => {
        counts = data.counts;
      },
    },
    libraryEntry: { findFirst: async () => ({ document: entry }) },
    catalogReference: {
      findMany: async ({
        where,
      }: {
        where: { OR: { source: string }[]; catalog: { category: Category } };
      }) =>
        where.OR.flatMap(({ source }) => {
          const item = stored[source];

          return item?.category === where.catalog.category
            ? [{ catalog: { ...item, id: item.catalogId } }]
            : [];
        }),
    },
  };
  const search = vi.fn(async (_request: CatalogSearchRequest) => ({
    results: [catalogRecord('searched')],
  }));
  const resolveReference = vi.fn(async () => catalogRecord('resolved'));
  const catalog = {
    capabilities: () => ({
      providers: enabled.map((provider) => ({
        provider,
        categories: [Category.Films, Category.Tv],
        referenceSources: ['tmdb', 'imdb'],
      })),
    }),
    search,
    resolveReference,
  };
  const associate = vi.fn(async (_owner: string, _input: { catalogId: string }) => ({
    previewToken: 'token',
  }));
  const runner = new CatalogMatchRunner(
    database as unknown as PrismaClient,
    catalog as unknown as CatalogSearchService,
    { associate } as unknown as LibraryMutationService,
    { pollMs: null, pace: () => 0 },
  );
  await runner.drain();

  return {
    counts,
    linked: associate.mock.calls[0]?.[1].catalogId,
    searchedProviders: search.mock.calls.map(([request]) => request.provider),
    resolveReference,
  };
}

describe('catalog match references', () => {
  test('links the stored item of a reference that no enabled provider resolves', async () => {
    const result = await run({
      jobProvider: 'tmdb',
      enabled: ['tmdb'],
      references: [KINOPOISK],
      stored: { kinopoisk: catalogRecord('stored') },
    });

    expect(result).toMatchObject({ linked: 'stored', searchedProviders: [] });
    expect(result.resolveReference).not.toHaveBeenCalled();
  });

  test('asks the provider for an IMDb ID that is not stored', async () => {
    const result = await run({ jobProvider: 'tmdb', enabled: ['tmdb'], references: [IMDB] });

    expect(result).toMatchObject({ linked: 'resolved', searchedProviders: [] });
    expect(result.resolveReference).toHaveBeenCalledWith('imdb', IMDB.id, 'en', 'tmdb');
  });

  test('resolves a reference through the provider of the job', async () => {
    const result = await run({
      jobProvider: 'kinopoisk',
      enabled: ['tmdb', 'kinopoisk'],
      references: [IMDB],
    });

    expect(result.resolveReference).toHaveBeenCalledWith('imdb', IMDB.id, 'en', 'kinopoisk');
  });

  test('does not link a stored item of another category', async () => {
    const result = await run({
      jobProvider: 'tmdb',
      enabled: ['tmdb'],
      references: [KINOPOISK],
      stored: { kinopoisk: catalogRecord('stored', Category.Tv) },
    });

    expect(result.linked).toBe('searched');
  });

  test('leaves the choice to the owner when the references name two items', async () => {
    const result = await run({
      jobProvider: 'tmdb',
      enabled: ['tmdb'],
      references: [IMDB, KINOPOISK],
      stored: { imdb: catalogRecord('first'), kinopoisk: catalogRecord('second') },
    });

    expect(result.linked).toBeUndefined();
    expect(result.counts).toEqual({ [CatalogMatchOutcome.Ambiguous]: 1 });
  });
});

describe('catalog match jobs of an earlier default provider', () => {
  test.each([
    ['its own provider when it is enabled', ['tmdb', 'kinopoisk'], 'kinopoisk'],
    ['the default provider when its own is disabled', ['tmdb'], 'tmdb'],
  ])('uses %s', async (_name, enabled, provider) => {
    const result = await run({ jobProvider: 'kinopoisk', enabled });

    expect(result.searchedProviders).toEqual([provider]);
    expect(result.counts).toEqual({ [CatalogMatchOutcome.Linked]: 1 });
  });

  test('reports failed entries when no provider is enabled', async () => {
    const result = await run({ jobProvider: 'kinopoisk', enabled: [] });

    expect(result.counts).toEqual({ [CatalogMatchOutcome.Failed]: 1 });
  });
});
