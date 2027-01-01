import type { CatalogBatchItem } from '@filecab/contracts';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createMarkCatalog, MARK_TITLES_KEY } from './mark-catalog';

/** Answers a batch request with one record for each ID. */
async function answer(catalogIds: string[]) {
  return {
    schemaVersion: 1 as const,
    items: catalogIds.map((catalogId) => ({ catalogId }) as CatalogBatchItem),
  };
}

const IDS = Array.from({ length: 60 }, (_, index) => `c${index}`);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('mark catalog', () => {
  test('stores the titles after a load, but not after the library deletion', async () => {
    vi.useFakeTimers();
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    let onDevice = true;
    const catalog = createMarkCatalog(vi.fn(answer), () => onDevice);

    await catalog.load(['c1']);
    await vi.runAllTimersAsync();
    expect(stored.get(MARK_TITLES_KEY)).toContain('c1');

    // The store of this load still waits when the sign-out removes the titles.
    await catalog.load(['c2']);
    onDevice = false;
    stored.clear();
    await vi.runAllTimersAsync();
    expect(stored.size).toBe(0);
  });

  test('reads a title of an earlier visit again and uses the stored one only offline', async () => {
    const old = { catalogId: 'c1', releaseState: 'airing' };
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify([['c1', old]]),
      setItem: () => {},
    });
    const fresh = { catalogId: 'c1', releaseState: 'complete' } as CatalogBatchItem;
    const request = vi
      .fn(async () => ({ schemaVersion: 1 as const, items: [fresh] }))
      .mockRejectedValueOnce(new Error('offline'));
    const catalog = createMarkCatalog(request, () => false);

    expect(await catalog.load(['c1'])).toEqual({ c1: old });
    expect(await catalog.load(['c1'])).toEqual({ c1: fresh });
  });

  test('reads at most 50 titles in one request and reads each title once', async () => {
    const request = vi.fn(answer);
    const catalog = createMarkCatalog(request, () => true);

    expect(Object.keys(await catalog.load(IDS))).toHaveLength(60);
    await catalog.load(IDS);
    expect(request.mock.calls.map(([ids]) => ids.length)).toEqual([50, 10]);
  });

  test('a failed request keeps the loaded titles available', async () => {
    const request = vi.fn(answer);
    const catalog = createMarkCatalog(request, () => true);
    await catalog.load(['c1']);
    request.mockRejectedValue(new Error('offline'));

    expect(Object.keys(await catalog.load(['c1', 'c2']))).toEqual(['c1']);
  });

  test('overlapping loads request each title once', async () => {
    const request = vi.fn(answer);
    const catalog = createMarkCatalog(request, () => true);
    const [first, second] = await Promise.all([
      catalog.load(['c1', 'c2']),
      catalog.load(['c2', 'c3']),
    ]);

    expect(Object.keys(first)).toEqual(['c1', 'c2']);
    expect(Object.keys(second)).toEqual(['c2', 'c3']);
    expect(request.mock.calls.map(([ids]) => ids)).toEqual([['c1', 'c2'], ['c3']]);
  });

  test('returns every title of a load that is larger than the memory cache', async () => {
    const catalog = createMarkCatalog(vi.fn(answer), () => true);
    const ids = Array.from({ length: 1100 }, (_, index) => `t${index}`);

    expect(Object.keys(await catalog.load(ids))).toHaveLength(1100);
  });
});
