import type {
  CatalogCapabilities,
  CatalogPosterResolveResponse,
  CatalogRecord,
  Locale,
  PageReference,
  CatalogSearchRequest,
  CatalogSearchResponse,
} from '@filecab/contracts';
import { PosterResolveStatus, type PosterResolution } from '../poster/models/poster';

/** The wait of a queued poster download when the response has no readable `Retry-After`. */
const DEFAULT_RETRY_AFTER_SECONDS = 5;

/** Reads typed public catalog data with cancellation and safe failure boundaries. */
export async function catalogRead<T>(
  origin: string,
  path: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(`${origin}/api/v1/catalog/${path}`, { signal });

  if (!response.ok) throw new Error('Catalog service unavailable');

  return (await response.json()) as T;
}

/** Reads deployment capabilities without sending owner data or credentials. */
export function catalogCapabilities(origin: string, signal: AbortSignal) {
  return catalogRead<CatalogCapabilities>(origin, 'capabilities', signal);
}

/** Serializes one catalog request independently of owner-library filters. */
export function catalogSearch(origin: string, request: CatalogSearchRequest, signal: AbortSignal) {
  const { filters, ...values } = request;
  const query = new URLSearchParams(
    Object.entries(values)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)]),
  );

  if (filters && Object.keys(filters).length) query.set('filters', JSON.stringify(filters));

  return catalogRead<CatalogSearchResponse>(origin, `search?${query}`, signal);
}

/** Resolves a provider reference from a page to a catalog record through the owning adapter. */
export function catalogReference(
  origin: string,
  reference: PageReference,
  locale: Locale,
  signal: AbortSignal,
) {
  const path = [reference.source, reference.id].map(encodeURIComponent);

  return catalogRead<CatalogRecord>(
    origin,
    `providers/${path.join('/')}?locale=${encodeURIComponent(locale)}`,
    signal,
  );
}

/**
 * Asks the server for the stored file of a title. `Pending` means that the download waits in the
 * server queue.
 */
export async function catalogPosterResolve(
  origin: string,
  catalogId: string,
): Promise<
  | Exclude<PosterResolution, { status: PosterResolveStatus.Pending | PosterResolveStatus.Queued }>
  | { status: PosterResolveStatus.Pending; retryAfterMs: number }
> {
  const path = `posters/${encodeURIComponent(catalogId)}/resolve`;
  // Anonymous by design. A session cookie would need the CSRF header.
  const response = await fetch(`${origin}/api/v1/catalog/${path}`, {
    method: 'POST',
    credentials: 'omit',
  });

  if (response.status === 202) {
    const seconds = Number(response.headers.get('Retry-After')) || DEFAULT_RETRY_AFTER_SECONDS;

    return { status: PosterResolveStatus.Pending, retryAfterMs: seconds * 1000 };
  }

  if (response.status === 404 || response.status === 429) {
    return { status: PosterResolveStatus.Unavailable };
  }

  if (!response.ok) throw new Error('Catalog service unavailable');

  const { posterUrlRu } = (await response.json()) as CatalogPosterResolveResponse;

  return { status: PosterResolveStatus.Resolved, link: posterUrlRu };
}
