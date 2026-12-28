import { ApiErrorCode } from '@filecab/contracts';
import { ApiException } from '../http/api-error';
import { measureRequestPart } from '../instrumentation/request-timing';
import { ListSyncProviderError } from '../list-sync/list-sync-adapter';
import type { RequestGate } from '../list-sync/provider-rate-limiter';
import type { ShikimoriCatalogClient, ShikimoriGraphqlAnime } from './models/shikimori-catalog';

/** The documented page size of `animes`. */
export const SHIKIMORI_CATALOG_BATCH_SIZE = 50;

/** Accepts a Shikimori anime ID. */
const SHIKIMORI_ANIME_ID = /^\d{1,12}$/;

/** A request that takes longer stops. */
const SHIKIMORI_CATALOG_TIMEOUT_MS = 20_000;

/** The fields of the catalog job. See specs/integration-shikimori-spec.md#public-graphql-api. */
const SHIKIMORI_CATALOG_FIELDS =
  'id kind status rating isCensored airedOn { year date } franchise ' +
  'statusesStats { status count } related { relationKind anime { id } }';

/** Shikimori denied access with HTTP 403. The job stops until an operator starts it again. */
export class ShikimoriCatalogDenied extends Error {
  constructor() {
    super('Shikimori denied access');
    this.name = 'ShikimoriCatalogDenied';
  }
}

/** Reads the public GraphQL API without a user token, through the shared Shikimori limit. */
export class ShikimoriGraphqlClient implements ShikimoriCatalogClient {
  constructor(
    private readonly origin: string,
    private readonly userAgent: string,
    private readonly gate: RequestGate,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async animes(
    ids: string[],
    isRunning: () => Promise<boolean>,
  ): Promise<ShikimoriGraphqlAnime[] | null> {
    // The IDs go into the query text, so only numeric IDs are sent.
    const numeric = ids.filter((id) => SHIKIMORI_ANIME_ID.test(id));

    if (!numeric.length) return [];

    await this.acquire();

    if (!(await isRunning())) return null;

    const query = `{ animes(ids: "${numeric.join(',')}", limit: ${SHIKIMORI_CATALOG_BATCH_SIZE}) { ${SHIKIMORI_CATALOG_FIELDS} } }`;
    let response: Response;

    try {
      response = await measureRequestPart('shikimori', () =>
        this.fetcher(new URL('/api/graphql', this.origin), {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': this.userAgent,
          },
          body: JSON.stringify({ query }),
          signal: AbortSignal.timeout(SHIKIMORI_CATALOG_TIMEOUT_MS),
        }),
      );
    } catch {
      throw new ApiException(504, ApiErrorCode.TransportError, 'Shikimori request failed', true);
    }

    if (response.status === 403) throw new ShikimoriCatalogDenied();

    if (response.status === 429)
      throw new ApiException(
        429,
        ApiErrorCode.RateLimited,
        'Shikimori rate limit',
        true,
        undefined,
        retryAfterSeconds(response),
      );

    if (response.status >= 500)
      throw new ApiException(
        503,
        ApiErrorCode.ProviderUnavailable,
        'Shikimori is unavailable',
        true,
        undefined,
        retryAfterSeconds(response),
      );

    if (!response.ok)
      throw new ApiException(502, ApiErrorCode.InvalidResponse, 'Shikimori rejected the request');

    return graphqlAnimes(await response.json().catch(() => null));
  }

  /** Waits for a slot of the job share. A long wait becomes a provider pause. */
  private async acquire(): Promise<void> {
    try {
      await this.gate.acquire();
    } catch (error) {
      if (!(error instanceof ListSyncProviderError)) throw error;

      throw new ApiException(
        429,
        ApiErrorCode.RateLimited,
        'Shikimori limit is busy',
        true,
        undefined,
        error.retryAfterMs === undefined ? undefined : Math.ceil(error.retryAfterMs / 1000),
      );
    }
  }
}

/** Returns the anime records of a GraphQL response, or throws for an invalid response. */
export function graphqlAnimes(body: unknown): ShikimoriGraphqlAnime[] {
  const animes = (body as { data?: { animes?: unknown } } | null)?.data?.animes;

  if (!Array.isArray(animes) || !animes.every(isAnime))
    throw new ApiException(502, ApiErrorCode.InvalidResponse, 'Invalid Shikimori response');

  return animes.map((anime) => ({ ...anime, id: String(anime.id) }));
}

/** Accepts a record with an anime ID. The job checks the other fields one by one. */
function isAnime(value: unknown): value is ShikimoriGraphqlAnime {
  if (typeof value !== 'object' || value === null) return false;

  const id = (value as { id?: unknown }).id;

  return (typeof id === 'string' && id.length > 0) || Number.isInteger(id);
}

/** Reads `Retry-After` in seconds, or as an HTTP date. */
function retryAfterSeconds(response: Response): number | undefined {
  const value = response.headers.get('Retry-After');

  if (!value) return undefined;

  const seconds = Number(value);

  if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));

  const time = Date.parse(value);

  return Number.isNaN(time) ? undefined : Math.max(0, Math.ceil((time - Date.now()) / 1000));
}
