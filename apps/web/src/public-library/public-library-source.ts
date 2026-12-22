import { useEffect, useState } from 'react';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { Category, Entry, PublicEntry } from '@filecab/contracts';
import type {
  RemoteLibraryCountRequest,
  RemoteLibraryRequest,
  RemoteLibraryResults,
  RemoteLibrarySource,
} from '@filecab/library';
import {
  PublicLibraryNotFoundError,
  filterParameters,
  pageParameters,
  readPublicLibraryCount,
  readPublicLibraryPage,
} from './public-library-request';

/** Wait for typing or draft changes to stop before requesting results. */
const QUERY_DELAY_MS = 500;

/** What the page knows about a public library: its category counts or that it does not exist. */
export interface PublicLibrarySummary {
  counts?: Record<Category, number>;
  notFound?: boolean;
}

/** The query key of the summary that the public library results keep for the page header. */
export function publicSummaryKey(username: string) {
  return ['public-library', username.toLowerCase(), 'summary'];
}

/** Retries a failed public read twice, but not a missing library. */
function retry(count: number, error: Error) {
  return !(error instanceof PublicLibraryNotFoundError) && count < 2;
}

/** Gives a public entry the fields of the browser. Its position stands in for the hidden UUID. */
function browserEntry(entry: PublicEntry, position: number): Entry {
  return {
    ...entry,
    schemaVersion: 1,
    entryId: `public-${position}`,
    catalogId: null,
    comment: '',
    sources: [],
    serverVersion: null,
    deleted: false,
  };
}

/** Delays a changed value while keeping the initial route available immediately. */
function useSettledValue<T>(value: T): T {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    if (value === settled) return;

    const timer = setTimeout(() => setSettled(value), QUERY_DELAY_MS);

    return () => clearTimeout(timer);
  }, [value, settled]);

  return settled;
}

/** Loads a single desktop page or appends one mobile page at a time. */
function usePublicResults(username: string, request: RemoteLibraryRequest): RemoteLibraryResults {
  const client = useQueryClient();
  const { mobile, ready, ...query } = request;
  const search = useSettledValue(query.query);
  const waiting = search !== query.query;
  // A mobile URL can contain any desktop page number. Only scrolling requests more data.
  const initialPageParam = mobile ? 1 : query.page;
  const parameters = pageParameters({ ...query, query: search, page: initialPageParam });
  const results = useInfiniteQuery({
    queryKey: ['public-library', username.toLowerCase(), 'page', mobile, parameters.toString()],
    initialPageParam,
    // The first desktop request waits for the measured page size.
    enabled: ready && !waiting,
    queryFn: ({ pageParam, signal }) => {
      const next = new URLSearchParams(parameters);
      next.set('page', String(pageParam));

      return readPublicLibraryPage(username, next, signal);
    },
    getNextPageParam: (last) => (mobile && last.page < last.pages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    retry,
  });
  const pages = results.data?.pages ?? [];
  const first = pages[0];
  const last = pages.at(-1);
  const notFound = results.error instanceof PublicLibraryNotFoundError;
  const settled = results.isPlaceholderData || waiting ? undefined : first;

  useEffect(() => {
    if (notFound) client.setQueryData(publicSummaryKey(username), { notFound: true });
    else if (settled)
      client.setQueryData<PublicLibrarySummary>(publicSummaryKey(username), {
        counts: settled.counts,
      });
  }, [client, username, notFound, settled]);

  return {
    entries: pages.flatMap((page, index) => {
      // The server clamps an out-of-range page if titles were removed during scrolling.
      if (mobile && page.page !== index + 1) return [];

      return page.entries.map((entry, offset) =>
        browserEntry(entry, (page.page - 1) * page.size + offset),
      );
    }),
    total: last?.total ?? 0,
    page: last?.page ?? 1,
    pages: last?.pages ?? 1,
    genres: settled?.genres ?? null,
    empty: settled ? settled.counts[request.category] === 0 : false,
    loading: !first && !results.isError,
    pending: waiting || results.isFetching || results.isPlaceholderData,
    failed: results.isError,
    loadMore: () => {
      if (settled && results.hasNextPage && !results.isFetching)
        void results.fetchNextPage({ cancelRefetch: false });
    },
    retry: () => {
      if (results.isFetchNextPageError) void results.fetchNextPage();
      else void results.refetch();
    },
  };
}

/** Counts the matches of the draft filters after the draft stays unchanged for a short time. */
function usePublicCount(
  username: string,
  { category, query, filters }: RemoteLibraryCountRequest,
): number | null {
  const draft = filters ? filterParameters(category, query, filters).toString() : null;
  const settled = useSettledValue(draft);
  const count = useQuery({
    queryKey: ['public-library', username.toLowerCase(), 'count', settled],
    queryFn: ({ signal }) =>
      readPublicLibraryCount(username, new URLSearchParams(settled!), signal),
    enabled: settled !== null && settled === draft,
    retry,
  });

  return draft !== null && settled === draft && count.data ? count.data.total : null;
}

/** Builds the server source of the public library of a username. */
export function publicLibrarySource(username: string): RemoteLibrarySource {
  return {
    useResults: (request) => usePublicResults(username, request),
    useCount: (request) => usePublicCount(username, request),
  };
}
