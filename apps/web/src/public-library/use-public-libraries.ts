import { useEffect, useState } from 'react';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import type { PublicLibraryList, PublicLibrarySort } from '@filecab/contracts';
import { API_ORIGIN } from '../auth/session';

/** The pause after the last search change before a request starts. */
const SEARCH_DELAY_MS = 300;

/** Reads one page of the public libraries anonymously. Cookies are not sent. */
async function readPublicLibraries(
  query: string,
  sort: PublicLibrarySort,
  page: number,
  signal: AbortSignal,
): Promise<PublicLibraryList> {
  const parameters = new URLSearchParams({ query, sort, page: String(page) });
  const response = await fetch(`${API_ORIGIN}/api/v1/public/libraries?${parameters}`, {
    credentials: 'omit',
    signal,
  });

  if (!response.ok) throw new Error('Public libraries unavailable');

  return (await response.json()) as PublicLibraryList;
}

/** Returns the value after it stays the same for the search delay. */
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), SEARCH_DELAY_MS);

    return () => clearTimeout(timer);
  }, [value]);

  return settled;
}

/** Reads the public libraries page by page. A new search keeps the old results while it loads. */
export function usePublicLibraries(query: string, sort: PublicLibrarySort) {
  const settled = useSettled(query.trim().toLowerCase());

  return useInfiniteQuery({
    queryKey: ['public-libraries', settled, sort],
    queryFn: ({ pageParam, signal }) => readPublicLibraries(settled, sort, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}
