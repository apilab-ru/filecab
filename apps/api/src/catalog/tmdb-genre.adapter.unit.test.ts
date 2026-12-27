import { ApiErrorCode, Locale } from '@filecab/contracts';
import { describe, expect, test, vi } from 'vitest';
import movieGenres from './fixtures/tmdb/genre-movie-list.json';
import tvGenres from './fixtures/tmdb/genre-tv-list.json';
import { TmdbGenreAdapter } from './tmdb-genre.adapter';
import { TmdbClient } from './tmdb.client';

/** Builds an adapter that answers each list request with its recorded fixture. */
function setup() {
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const fixture = (input as URL).pathname === '/3/genre/tv/list' ? tvGenres : movieGenres;

    return new Response(JSON.stringify(fixture));
  });
  const client = new TmdbClient(
    { origin: 'https://api.themoviedb.org', accessToken: 'token', timeoutMs: 1000, retries: 0 },
    { acquire: async () => undefined, coolDown: async () => undefined },
    fetcher,
  );

  return { adapter: new TmdbGenreAdapter(client), fetcher };
}

describe('TMDB genre dictionary', () => {
  test('merges the film and TV lists by ID in the language of the locale', async () => {
    const { adapter, fetcher } = setup();
    const { genres } = await adapter.fetchGenres(Locale.Ru, new AbortController().signal, 100_000);
    const ids = genres.map(({ externalId }) => externalId);
    const listed = [...movieGenres.genres, ...tvGenres.genres].map(({ id }) => String(id));

    expect(ids.sort()).toEqual([...new Set(listed)].sort());
    expect(genres).toContainEqual({
      externalId: '10759',
      labels: [{ language: 'ru', text: 'Action & Adventure' }],
    });
    expect(fetcher.mock.calls.map(([url]) => String(url)).sort()).toEqual([
      'https://api.themoviedb.org/3/genre/movie/list?language=ru-RU',
      'https://api.themoviedb.org/3/genre/tv/list?language=ru-RU',
    ]);
    // The crosswalk covers each ID of the complete dictionaries.
    expect(ids.filter((id) => !adapter.canonicalMappings.has(id))).toEqual([]);
  });

  test('applies the byte limit and the abort signal of the caller', async () => {
    const { adapter, fetcher } = setup();
    const controller = new AbortController();

    await expect(adapter.fetchGenres(Locale.En, controller.signal, 10)).rejects.toMatchObject({
      code: ApiErrorCode.InvalidResponse,
    });

    controller.abort();

    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  test('cancels the other list request when one request fails', async () => {
    const { adapter, fetcher } = setup();
    let pending: AbortSignal | undefined;
    fetcher.mockImplementation((input, init) => {
      if ((input as URL).pathname === '/3/genre/tv/list') {
        pending = init!.signal!;

        return new Promise((_resolve, reject) =>
          pending!.addEventListener('abort', () => reject(pending!.reason)),
        );
      }

      return Promise.resolve(new Response('not JSON'));
    });

    await expect(
      adapter.fetchGenres(Locale.En, new AbortController().signal, 100_000),
    ).rejects.toMatchObject({ code: ApiErrorCode.InvalidResponse });
    expect(pending?.aborted).toBe(true);
  });
});
