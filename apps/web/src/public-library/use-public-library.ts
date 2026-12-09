import { useQuery } from '@tanstack/react-query';
import type { PublicLibrary } from '@filecab/contracts';
import { API_ORIGIN } from '../auth/session';

/** Marks a public library that does not exist or is not public. */
export class PublicLibraryNotFoundError extends Error {}

/** Reads a public library anonymously. Cookies are not sent. */
async function readPublicLibrary(username: string, signal: AbortSignal): Promise<PublicLibrary> {
  const response = await fetch(
    `${API_ORIGIN}/api/v1/public/libraries/${encodeURIComponent(username)}`,
    { credentials: 'omit', signal },
  );

  if (response.status === 404) throw new PublicLibraryNotFoundError();

  if (!response.ok) throw new Error('Public library unavailable');

  return (await response.json()) as PublicLibrary;
}

/**
 * Reads the public library of a username. The page and its category tabs share one request.
 * Without a username, it reads nothing.
 */
export function usePublicLibrary(username: string | undefined) {
  return useQuery({
    queryKey: ['public-library', username?.toLowerCase()],
    queryFn: ({ signal }) => readPublicLibrary(username!, signal),
    enabled: username !== undefined,
    retry: (count, error) => !(error instanceof PublicLibraryNotFoundError) && count < 2,
  });
}
