import { afterEach, expect, test, vi } from 'vitest';
import { PosterMode, PosterResolveStatus } from './models/poster';
import { createPosterModeStore, POSTER_MODE_KEY } from './poster-mode-store';
import { createPosterResolveStore } from './poster-resolve-store';
import { posterSrc, selectPoster } from './poster-selection';

const TMDB = 'https://image.tmdb.org/t/p/w342/a.jpg';
const KINOPOISK = 'https://avatars.mds.yandex.net/a.jpg';
const STORED = '/posters/abc.jpg';
const ORIGIN = 'https://api.example';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('selects the link of the mode, then the other link one time, then the fallback', () => {
  const snapshot = { posterUrl: TMDB, posterUrlRu: KINOPOISK };
  const select = (mode: PosterMode, failures = {}) =>
    selectPoster(snapshot, mode, {}, failures).link;

  expect(select(PosterMode.Global)).toBe(TMDB);
  expect(select(PosterMode.Russia)).toBe(KINOPOISK);
  expect(select(PosterMode.Global, { [TMDB]: 1 })).toBe(KINOPOISK);
  expect(select(PosterMode.Russia, { [KINOPOISK]: 1 })).toBe(TMDB);
  expect(select(PosterMode.Global, { [TMDB]: 1, [KINOPOISK]: 1 })).toBeNull();
  // An older server sends no Russia link.
  expect(selectPoster({ posterUrl: KINOPOISK }, PosterMode.Russia, {}, {}).link).toBe(KINOPOISK);
});

test('waits for the resolve of a failed stored file and loads the result one time', () => {
  const snapshot = { posterUrl: TMDB, posterUrlRu: STORED };
  const select = (resolution: Parameters<typeof selectPoster>[2][string], failures: object) =>
    selectPoster(snapshot, PosterMode.Russia, { abc: resolution }, { ...failures });
  const resolved = { status: PosterResolveStatus.Resolved, link: STORED } as const;
  const moved = { status: PosterResolveStatus.Resolved, link: KINOPOISK } as const;

  expect(select({ status: PosterResolveStatus.Pending }, { [STORED]: 1 }).link).toBeNull();
  expect(select(resolved, { [STORED]: 1 })).toEqual({ link: STORED, attempt: 1 });
  expect(select(resolved, { [STORED]: 2 }).link).toBe(TMDB);
  expect(select(moved, { [STORED]: 1 }).link).toBe(KINOPOISK);
  expect(select({ status: PosterResolveStatus.Unavailable }, { [STORED]: 1 }).link).toBeNull();
  expect(select({ status: PosterResolveStatus.Failed }, { [STORED]: 1 }).link).toBe(TMDB);
  expect(posterSrc(ORIGIN, STORED)).toBe(`${ORIGIN}${STORED}`);
});

test('sends one resolve request and repeats it one time after Retry-After', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn(
    async () => new Response(null, { status: 202, headers: { 'Retry-After': '7' } }),
  );
  vi.stubGlobal('fetch', fetch);
  const store = createPosterResolveStore();

  store.getState().resolve(ORIGIN, 'abc');
  store.getState().resolve(ORIGIN, 'abc');
  await vi.advanceTimersByTimeAsync(6999);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(`${ORIGIN}/api/v1/catalog/posters/abc/resolve`, {
    method: 'POST',
    credentials: 'omit',
  });

  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(store.getState().resolutions.abc).toEqual({ status: PosterResolveStatus.Failed });
});

test('keeps the resolved link and reports a missing poster', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.includes('/abc/')
        ? Response.json({ schemaVersion: 1, posterUrlRu: KINOPOISK })
        : new Response(null, { status: 404 }),
    ),
  );
  const store = createPosterResolveStore();

  store.getState().resolve(ORIGIN, 'abc');
  store.getState().resolve(ORIGIN, 'none');

  await vi.waitFor(() =>
    expect(store.getState().resolutions).toEqual({
      abc: { status: PosterResolveStatus.Resolved, link: KINOPOISK },
      none: { status: PosterResolveStatus.Unavailable },
    }),
  );
});

test('uses the last mode at once and probes one time', async () => {
  const storage = new Map([[POSTER_MODE_KEY, PosterMode.Russia as string]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  const probe = vi.fn(async () => true);
  const store = createPosterModeStore(probe);

  store.getState().start();
  store.getState().start();
  expect(store.getState().mode).toBe(PosterMode.Russia);

  await vi.waitFor(() => expect(store.getState().mode).toBe(PosterMode.Global));
  expect(storage.get(POSTER_MODE_KEY)).toBe(PosterMode.Global);
  expect(probe).toHaveBeenCalledTimes(1);
});

test('shows the other link while the resolve waits, then the resolved file', () => {
  const snapshot = { posterUrl: TMDB, posterUrlRu: STORED };
  const select = (status: PosterResolveStatus.Queued, failures: Record<string, number>) =>
    selectPoster(snapshot, PosterMode.Russia, { abc: { status } }, failures);
  const queued = PosterResolveStatus.Queued;

  expect(select(queued, { [STORED]: 1 }).link).toBe(TMDB);
  expect(select(queued, { [STORED]: 1, [TMDB]: 1 }).link).toBeNull();
  expect(
    selectPoster(
      snapshot,
      PosterMode.Russia,
      { abc: { status: PosterResolveStatus.Resolved, link: STORED } },
      { [STORED]: 1, [TMDB]: 1 },
    ),
  ).toEqual({ link: STORED, attempt: 1 });
});

test('repeats after a long Retry-After, at most one hour later', async () => {
  vi.useFakeTimers();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 202, headers: { 'Retry-After': '7200' } }))
    .mockResolvedValueOnce(Response.json({ schemaVersion: 1, posterUrlRu: STORED }));
  vi.stubGlobal('fetch', fetch);
  const store = createPosterResolveStore();

  store.getState().resolve(ORIGIN, 'abc');
  await vi.advanceTimersByTimeAsync(3_599_999);
  store.getState().resolve(ORIGIN, 'abc');
  expect(store.getState().resolutions.abc).toEqual({ status: PosterResolveStatus.Queued });
  expect(vi.getTimerCount()).toBe(1);

  await vi.advanceTimersByTimeAsync(1);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(store.getState().resolutions.abc).toEqual({
    status: PosterResolveStatus.Resolved,
    link: STORED,
  });
});
