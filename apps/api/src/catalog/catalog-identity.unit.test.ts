import { ApiErrorCode, Category, Granularity, emptySnapshot } from '@filecab/contracts';
import { describe, expect, test, vi } from 'vitest';
import type { PrismaClient } from '../generated/prisma/client';
import type { CatalogGenreResolver } from './catalog-genre-resolver';
import { CatalogIdentityService } from './catalog-identity.service';

const TMDB = { source: 'tmdb', id: 'movie/1' };

const IMDB = { source: 'imdb', id: 'tt0000001' };

const SNAPSHOT = { ...emptySnapshot(), titles: { en: 'New' }, references: [TMDB, IMDB] };

/** Builds the service over two stored items: one owns the TMDB ID, the other owns the IMDb ID. */
function setup() {
  const stored = ({ source, id }: typeof TMDB, catalogId: string) => ({
    source,
    externalId: id,
    catalogId,
    catalog: {
      category: Category.Films,
      granularity: Granularity.Film,
      snapshot: { ...emptySnapshot(), references: [{ source, id }] },
      alternativeTitles: [],
      fetchedAt: null,
    },
  });
  const update = vi.fn(async (_input: { where: { id: string } }) => undefined);
  const createMany = vi.fn();
  const transaction = {
    catalogReference: {
      findMany: async () => [stored(IMDB, 'imdb-item'), stored(TMDB, 'tmdb-item')],
      createMany,
    },
    catalogItem: { update },
    $queryRaw: async () => [{ value: '' }],
  };
  const database = { $transaction: (run: (client: unknown) => unknown) => run(transaction) };
  const transact = vi.spyOn(database, '$transaction');
  const service = new CatalogIdentityService(
    database as unknown as PrismaClient,
    { prepare: async () => (genres: string[]) => genres } as CatalogGenreResolver,
  );

  return { service, transact, update, createMany };
}

describe('references of one record that belong to two items', () => {
  test('the primary source selects the item and the foreign reference stays with its owner', async () => {
    const { service, update, createMany } = setup();
    const merge = vi.fn((_stored, incoming) => incoming);
    const record = await service.observe(Category.Films, Granularity.Film, SNAPSHOT, [], {
      primarySource: 'tmdb',
      merge,
    });

    expect(record).toMatchObject({ catalogId: 'tmdb-item', snapshot: { references: [TMDB] } });
    expect(update.mock.calls[0]?.[0].where.id).toBe('tmdb-item');
    expect(createMany).not.toHaveBeenCalled();
    expect(merge).toHaveBeenCalledWith(expect.anything(), expect.anything(), 'tmdb-item', {
      fetchedAt: null,
      foreignReferences: [IMDB],
    });
  });

  test('a kept title is not an other name', async () => {
    const { service } = setup();
    const record = await service.observe(
      Category.Films,
      Granularity.Film,
      SNAPSHOT,
      ['Kept title', 'Other name'],
      {
        primarySource: 'tmdb',
        merge: (_stored, incoming) => ({ ...incoming, titles: { ru: 'Kept title' } }),
      },
    );

    expect(record.alternativeTitles).toEqual(['Other name']);
  });

  test('a record without a primary source is a conflict', async () => {
    const { service, update } = setup();

    await expect(service.observe(Category.Films, Granularity.Film, SNAPSHOT)).rejects.toMatchObject(
      { code: ApiErrorCode.Conflict },
    );
    expect(update).not.toHaveBeenCalled();
  });
});

test('a conflict at commit, which has no Prisma code, is tried again', async () => {
  const { service, transact } = setup();
  transact.mockRejectedValueOnce(new Error('TransactionWriteConflict'));

  const record = await service.observe(Category.Films, Granularity.Film, SNAPSHOT, [], {
    primarySource: 'tmdb',
  });

  expect(record.catalogId).toBe('tmdb-item');
  expect(transact).toHaveBeenCalledTimes(2);
});
