import type { CatalogRecord } from '@filecab/contracts';
import { describe, expect, test, vi } from 'vitest';
import { createMarkCatalog } from './mark-catalog';

/** Answers a batch request with one record for each ID. */
async function answer(catalogIds: string[]) {
  return {
    schemaVersion: 1 as const,
    items: catalogIds.map((catalogId) => ({ catalogId }) as CatalogRecord),
  };
}

const IDS = Array.from({ length: 60 }, (_, index) => `c${index}`);

describe('mark catalog', () => {
  test('reads at most 50 titles in one request and reads each title once', async () => {
    const request = vi.fn(answer);
    const catalog = createMarkCatalog(request);

    expect(Object.keys(await catalog.load(IDS))).toHaveLength(60);
    await catalog.load(IDS);
    expect(request.mock.calls.map(([ids]) => ids.length)).toEqual([50, 10]);
  });

  test('a failed request keeps the loaded titles available', async () => {
    const request = vi.fn(answer);
    const catalog = createMarkCatalog(request);
    await catalog.load(['c1']);
    request.mockRejectedValue(new Error('offline'));

    expect(Object.keys(await catalog.load(['c1', 'c2']))).toEqual(['c1']);
  });

  test('overlapping loads request each title once', async () => {
    const request = vi.fn(answer);
    const catalog = createMarkCatalog(request);
    const [first, second] = await Promise.all([
      catalog.load(['c1', 'c2']),
      catalog.load(['c2', 'c3']),
    ]);

    expect(Object.keys(first)).toEqual(['c1', 'c2']);
    expect(Object.keys(second)).toEqual(['c2', 'c3']);
    expect(request.mock.calls.map(([ids]) => ids)).toEqual([['c1', 'c2'], ['c3']]);
  });

  test('returns every title of a load that is larger than the memory cache', async () => {
    const catalog = createMarkCatalog(vi.fn(answer));
    const ids = Array.from({ length: 1100 }, (_, index) => `t${index}`);

    expect(Object.keys(await catalog.load(ids))).toHaveLength(1100);
  });
});
