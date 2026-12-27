import { useContext, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminContext } from './models/admin-context';
import { ADMIN_JOBS, type AdminJobStatus, type AdminJobTarget } from './models/admin-job';
import { isJobActive } from './models/job-state';
import { OperatorApiError } from './models/operator-api-error';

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

/** Reads the TMDB queue counts, and reads them again while the TMDB import is active. */
export function useImportQueue(active: boolean) {
  const { ownerId, api } = useAdmin();
  const query = useQuery({
    queryKey: ['admin', ownerId, 'queue'],
    queryFn: () => api.importQueue('tmdb'),
    refetchInterval: active ? POLL_INTERVAL : false,
  });
  useDenial(query.error);

  return query;
}

/** Reads the poster state. It also lists the active provider pauses. */
export function usePosterStatus() {
  const { ownerId, api } = useAdmin();
  const query = useQuery({
    queryKey: ['admin', ownerId, 'posters'],
    queryFn: () => api.posters(),
  });
  useDenial(query.error);

  return query;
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
