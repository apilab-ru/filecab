import { expect, test, vi } from 'vitest';
import { fetchKinopoisk } from './kinopoisk-fetch';

/** Sends a request to the old host. The fake server answers with the given responses in order. */
function send(...responses: Response[]) {
  const fetcher = vi.fn<typeof fetch>();

  for (const response of responses) fetcher.mockResolvedValueOnce(response);

  const result = fetchKinopoisk(
    fetcher,
    new URL('https://api.kinopoisk.dev/v1.4/movie/1'),
    'fixture-key',
    AbortSignal.timeout(1000),
  );

  return { result, hosts: () => fetcher.mock.calls.map(([url]) => (url as URL).host) };
}

/** Builds a redirect to an address. */
function redirect(location: string): Response {
  return new Response(null, { status: 301, headers: { location } });
}

test('follows the redirect of the old host to the current one', async () => {
  const { result, hosts } = send(
    redirect('https://api.poiskkino.dev/v1.4/movie/1'),
    redirect('/v1.5/movie/1'),
    Response.json({ id: 1 }),
  );

  expect(await (await result).json()).toEqual({ id: 1 });
  expect(hosts()).toEqual(['api.kinopoisk.dev', 'api.poiskkino.dev', 'api.poiskkino.dev']);
});

test.each([
  ['another host', 'https://example.com/v1.4/movie/1'],
  ['a host that only ends like a Kinopoisk host', 'https://evil-api.poiskkino.dev/'],
  ['plain HTTP', 'http://api.poiskkino.dev/v1.4/movie/1'],
])('does not send the key to %s', async (_case, location) => {
  const { result, hosts } = send(redirect(location));

  await expect(result).rejects.toThrow('Kinopoisk redirect refused');
  expect(hosts()).toEqual(['api.kinopoisk.dev']);
});

test('stops a redirect loop', async () => {
  const loop = Array.from({ length: 10 }, () => redirect('/v1.4/movie/1'));
  const { result, hosts } = send(...loop);

  await expect(result).rejects.toThrow('Kinopoisk redirect refused');
  expect(hosts().length).toBeLessThan(10);
});
