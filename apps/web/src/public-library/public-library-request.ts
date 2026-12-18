import {
  LIBRARY_BOUND_PARAMETERS,
  LIBRARY_LIST_PARAMETERS,
  type Category,
  type LibraryFilters,
  type PublicLibraryCount,
  type PublicLibraryPage,
} from '@filecab/contracts';
import type { RemoteLibraryRequest } from '@filecab/library';
import { API_ORIGIN } from '../auth/session';

/** Marks a public library that does not exist or is not public. */
export class PublicLibraryNotFoundError extends Error {}

/** Builds the API parameters of a public library search and filters, with the library URL keys. */
export function filterParameters(category: Category, query: string, filters: LibraryFilters) {
  const parameters = new URLSearchParams({ category });

  if (query) parameters.set('q', query);

  for (const [field, key] of Object.entries(LIBRARY_LIST_PARAMETERS) as [
    keyof typeof LIBRARY_LIST_PARAMETERS,
    string,
  ][])
    for (const value of filters[field]) parameters.append(key, value);

  for (const [field, key] of Object.entries(LIBRARY_BOUND_PARAMETERS) as [
    keyof typeof LIBRARY_BOUND_PARAMETERS,
    string,
  ][]) {
    const value = filters[field];

    if (value !== null) parameters.set(key, String(value));
  }

  return parameters;
}

/** Builds the API parameters of one public library page. Layout parameters are not sent. */
export function pageParameters(request: Omit<RemoteLibraryRequest, 'mobile' | 'ready'>) {
  const parameters = filterParameters(request.category, request.query, request.filters);
  parameters.set('sort', request.sort);
  parameters.set('order', request.order);
  parameters.set('page', String(request.page));
  parameters.set('size', String(request.size));
  parameters.set('locale', request.locale);

  return parameters;
}

/** Reads a public library route anonymously. Cookies are not sent. */
async function readPublic<T>(
  username: string,
  path: string,
  parameters: URLSearchParams,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(
    `${API_ORIGIN}/api/v1/public/libraries/${encodeURIComponent(username)}/${path}?${parameters}`,
    { credentials: 'omit', signal },
  );

  if (response.status === 404) throw new PublicLibraryNotFoundError();

  if (!response.ok) throw new Error('Public library unavailable');

  return (await response.json()) as T;
}

/** Reads one page of a public library. */
export function readPublicLibraryPage(
  username: string,
  parameters: URLSearchParams,
  signal: AbortSignal,
) {
  return readPublic<PublicLibraryPage>(username, 'entries', parameters, signal);
}

/** Counts the matches of a public library search and filters. */
export function readPublicLibraryCount(
  username: string,
  parameters: URLSearchParams,
  signal: AbortSignal,
) {
  return readPublic<PublicLibraryCount>(username, 'entries/count', parameters, signal);
}
