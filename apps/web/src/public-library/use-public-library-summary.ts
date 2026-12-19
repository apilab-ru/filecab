import { useQuery } from '@tanstack/react-query';
import { publicSummaryKey, type PublicLibrarySummary } from './public-library-source';

/**
 * Reads what the public library results know about a username: its category counts or that it
 * does not exist. The results keep this summary. It sends no request itself.
 */
export function usePublicLibrarySummary(username: string | undefined) {
  return useQuery<PublicLibrarySummary>({
    queryKey: publicSummaryKey(username ?? ''),
    queryFn: () => Promise.resolve({}),
    enabled: false,
  }).data;
}
