import { useContext, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminContext, type AdminContextValue } from './models/admin-context';
import { ADMIN_JOBS, type AdminJobStatus, type AdminJobTarget } from './models/admin-job';
import { isJobActive } from './models/job-state';
import { OperatorApiError } from './models/operator-api-error';
import { periodStart } from './period';
import { readRuns } from './read-runs';
import type { HistoryFilter } from './models/history-filter';

/** The time between two status reads of an active job. */
const POLL_INTERVAL = 5000;

/** Reads the operator context of the panel. */
export function useAdmin() {
  const context = useContext(AdminContext);

  if (!context) throw new Error('useAdmin must be used inside AdminPanel.');

  return context;
}

/** Reports a `403` of an operator request to the panel. */
function useDenial(error: unknown) {
  const { deny } = useAdmin();

  useEffect(() => {
    if (error instanceof OperatorApiError && error.status === 403) deny();
  }, [error, deny]);
}

/**
 * Reads the status of one job. While the job is queued or running, it reads again each 5 seconds.
 * The reads stop in a hidden tab, and the query reads again when the tab becomes visible.
 */
export function useJobStatus(target: AdminJobTarget) {
  const { ownerId, api } = useAdmin();
  const query = useQuery({
    queryKey: ['admin', ownerId, 'job', target],
    queryFn: () => api.jobStatus(ADMIN_JOBS[target]),
    refetchInterval: ({ state }) => (isJobActive(state.data?.job) ? POLL_INTERVAL : false),
    refetchOnWindowFocus: 'always',
  });
  useDenial(query.error);

  return query;
}

/** Runs one operator read and reports a refusal to the panel. */
function useAdminQuery<T>(
  key: unknown[],
  queryFn: (api: AdminContextValue['api']) => Promise<T>,
  refetchInterval: number | false = false,
) {
  const { ownerId, api } = useAdmin();
  const query = useQuery({
    queryKey: ['admin', ownerId, ...key],
    queryFn: () => queryFn(api),
    refetchInterval,
  });
  useDenial(query.error);

  return query;
}

/**
 * Reads the TMDB queue counts, and reads them again while the TMDB import is active.
 * It reads them once more when the import finishes.
 */
export function useImportQueue(active: boolean) {
  const query = useAdminQuery(
    ['queue'],
    (api) => api.importQueue('tmdb'),
    active ? POLL_INTERVAL : false,
  );
  const { refetch } = query;
  const wasActive = useRef(active);

  useEffect(() => {
    if (wasActive.current && !active) void refetch();

    wasActive.current = active;
  }, [active, refetch]);

  return query;
}

/** Reads the poster state. It also lists the active provider pauses. */
export function usePosterStatus() {
  return useAdminQuery(['posters'], (api) => api.posters());
}

/** Reads the daily job statistics of a period. */
export function useJobDaily(filter: HistoryFilter, days: number) {
  return useAdminQuery(['daily', filter, days], (api) => api.jobDaily({ ...filter, days }));
}

/** Reads the runs of a period, the newest first. */
export function useJobRuns(filter: HistoryFilter, days: number) {
  return useAdminQuery(['runs', filter, days], (api) => readRuns(api, filter, periodStart(days)));
}

/** Reads the genre review of one provider, or of all providers. */
export function useGenreReview(provider?: string) {
  return useAdminQuery(['genre-review', provider], (api) => api.genreReview(provider));
}

/** Reads the public genre list of the genre picker. */
export function useGenres() {
  return useAdminQuery(['genres'], (api) => api.genres());
}

/** Runs one operator action and reports a refusal to the panel. */
export function useAdminMutation<T, V = void>(
  mutationFn: (api: AdminContextValue['api'], variables: V) => Promise<T>,
  onSuccess?: (result: T) => void,
) {
  const { api } = useAdmin();
  const mutation = useMutation({
    mutationFn: (variables: V) => mutationFn(api, variables),
    onSuccess,
  });
  useDenial(mutation.error);

  return mutation;
}

/** Marks operator reads as outdated after an action. */
export function useAdminRefresh() {
  const { ownerId } = useAdmin();
  const queryClient = useQueryClient();

  return (...keys: string[]) => {
    for (const key of keys)
      void queryClient.invalidateQueries({ queryKey: ['admin', ownerId, key] });
  };
}

/** Starts or stops one job and stores the returned status. */
export function useJobAction(target: AdminJobTarget) {
  const { ownerId, api } = useAdmin();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (start: boolean): Promise<AdminJobStatus> =>
      start ? api.startJob(ADMIN_JOBS[target]) : api.stopJob(ADMIN_JOBS[target]),
    onSuccess: async (status) => {
      const queryKey = ['admin', ownerId, 'job', target];
      // An older status read must not replace the result of the action.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, status);
    },
  });
  useDenial(mutation.error);

  return mutation;
}
