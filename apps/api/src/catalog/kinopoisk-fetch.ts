/** The hosts of Kinopoisk Dev. The old host redirects to the current one. */
const KINOPOISK_HOSTS: ReadonlySet<string> = new Set(['api.poiskkino.dev', 'api.kinopoisk.dev']);

const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

const MAX_REDIRECTS = 5;

/** Tells whether the API key can go to an address: the configured origin or a Kinopoisk host. */
function isTrusted(url: URL, origin: string): boolean {
  return (
    url.origin === origin ||
    (url.protocol === 'https:' && !url.port && KINOPOISK_HOSTS.has(url.hostname))
  );
}

/**
 * Sends an authenticated GET request to Kinopoisk. It follows redirects itself, because `fetch`
 * would send the API key to every host. A refused redirect rejects as a network failure does.
 */
export async function fetchKinopoisk(
  request: typeof fetch,
  url: URL,
  apiKey: string,
  signal: AbortSignal,
): Promise<Response> {
  let target = url;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const response = await request(target, {
      headers: { accept: 'application/json', 'X-API-KEY': apiKey },
      redirect: 'manual',
      signal,
    });
    const location = response.headers.get('location');

    if (!REDIRECT_STATUSES.has(response.status) || !location) return response;

    await response.body?.cancel();

    if (!URL.canParse(location, target.href)) break;

    target = new URL(location, target);

    if (!isTrusted(target, url.origin)) break;
  }

  throw new Error('Kinopoisk redirect refused', { cause: { code: 'E_REDIRECT_REFUSED' } });
}
