import {
  CatalogJobType,
  type ApiError,
  type CatalogCacheClearResponse,
  type CatalogEnrichmentStatus,
  type CatalogEntrySyncResult,
  type CatalogImportJobKind,
  type CatalogImportQueue,
  type CatalogImportStatus,
  type CatalogJobDaily,
  type CatalogJobHistory,
  type CatalogPosterAdminStatus,
  type CatalogRefreshStatus,
  type GenreConflictResolveRequest,
  type GenreMappingChangeResponse,
  type GenreMappingReviewRequest,
  type GenreRefreshResponse,
  type GenreResponse,
  type GenreReviewResponse,
  type Locale,
  type QuickMarkingJobStatus,
} from '@filecab/contracts';
import { API_ORIGIN, fetchOwnerRequest, queryClient } from '../auth/session';
import type { AdminJobDefinition, AdminJobStatus } from './models/admin-job';
import { OperatorApiError } from './models/operator-api-error';

/** Selects a page or a period of the job history. */
export interface JobHistoryQuery {
  type: CatalogJobType;
  provider?: string;
  kind?: CatalogImportJobKind;
  state?: string;
  limit?: number;
  cursor?: string;
  days?: number;
}

/** The job route of each job type, below `/catalog/admin`. */
const JOB_PATHS: Record<CatalogJobType, string> = {
  [CatalogJobType.Import]: 'import',
  [CatalogJobType.Refresh]: 'refresh',
  [CatalogJobType.Enrichment]: 'enrichment',
  [CatalogJobType.QuickMarking]: 'quick-marking',
};

/** Builds a query string from the defined values. */
function search(values: object): string {
  const parameters = new URLSearchParams();

  for (const [key, value] of Object.entries(values))
    if (value !== undefined) parameters.set(key, String(value));

  const text = parameters.toString();

  return text ? `?${text}` : '';
}

/** Reads the common error envelope of a failed response. */
async function readError(response: Response): Promise<OperatorApiError> {
  const body = (await response.json().catch(() => null)) as Partial<ApiError> | null;

  return new OperatorApiError(
    body?.message ?? `HTTP ${response.status}`,
    response.status,
    body?.correlationId,
  );
}

/**
 * Sends one operator request. A `401` gets one session refresh of the website. A lost session
 * reloads the account, so the page shows the sign-in prompt.
 */
async function send<T>(ownerId: string, path: string, method = 'GET', body?: unknown): Promise<T> {
  const request = () => fetchOwnerRequest(ownerId, `/catalog/admin/${path}`, method, body);
  let response: Response;

  try {
    response = await request();

    // The next request reads the account again, which rotates an expired session.
    if (response.status === 401) response = await request();
  } catch (error) {
    void queryClient.invalidateQueries({ queryKey: ['account'] });

    throw error;
  }

  if (response.status === 401) void queryClient.invalidateQueries({ queryKey: ['account'] });

  if (!response.ok) throw await readError(response);

  return (await response.json()) as T;
}

/** Reads the public genre list. It needs no session. */
async function readGenres(): Promise<GenreResponse> {
  const response = await fetch(`${API_ORIGIN}/api/v1/catalog/genres`, { credentials: 'include' });

  if (!response.ok) throw await readError(response);

  return (await response.json()) as GenreResponse;
}

/** Creates the client of the operator routes for one signed-in account. */
export function createOperatorApi(ownerId: string) {
  const jobPath = ({ type }: AdminJobDefinition) => JOB_PATHS[type];
  // A quick marking route takes the `job` value in place of the provider.
  const jobKey = ({ provider, job }: AdminJobDefinition) => (job ? { job } : { provider });
  const jobBody = (definition: AdminJobDefinition) => {
    const key = jobKey(definition);

    return Object.values(key).some(Boolean) ? key : undefined;
  };

  return {
    jobStatus: (job: AdminJobDefinition): Promise<AdminJobStatus> =>
      send<
        CatalogImportStatus | CatalogRefreshStatus | CatalogEnrichmentStatus | QuickMarkingJobStatus
      >(ownerId, `${jobPath(job)}${search(jobKey(job))}`),
    startJob: (job: AdminJobDefinition) =>
      send<AdminJobStatus>(ownerId, jobPath(job), 'POST', jobBody(job)),
    stopJob: (job: AdminJobDefinition) =>
      send<AdminJobStatus>(ownerId, `${jobPath(job)}/stop`, 'POST', jobBody(job)),
    importQueue: (provider: string) =>
      send<CatalogImportQueue>(ownerId, `import/queue${search({ provider })}`),
    publishEntries: () => send<CatalogEntrySyncResult>(ownerId, 'refresh/entries', 'POST'),
    jobHistory: (query: JobHistoryQuery) =>
      send<CatalogJobHistory>(ownerId, `jobs${search(query)}`),
    jobDaily: (query: JobHistoryQuery) =>
      send<CatalogJobDaily>(ownerId, `jobs/daily${search(query)}`),
    genres: readGenres,
    posters: () => send<CatalogPosterAdminStatus>(ownerId, 'posters'),
    refreshGenres: (provider: string, locale: Locale) =>
      send<GenreRefreshResponse>(ownerId, 'genres/refresh', 'POST', { provider, locale }),
    genreReview: (provider?: string) =>
      send<GenreReviewResponse>(
        ownerId,
        `genres/review${search({ provider, includeVerified: true })}`,
      ),
    resolveGenreConflict: (conflictId: string, body: GenreConflictResolveRequest) =>
      send<GenreMappingChangeResponse>(
        ownerId,
        `genres/conflicts/${encodeURIComponent(conflictId)}/resolve`,
        'POST',
        body,
      ),
    reviewGenreMapping: (provider: string, externalId: string, body: GenreMappingReviewRequest) =>
      send<GenreMappingChangeResponse>(
        ownerId,
        `genres/mappings/${encodeURIComponent(provider)}/${encodeURIComponent(externalId)}`,
        'POST',
        body,
      ),
    clearCache: (provider?: string) =>
      send<CatalogCacheClearResponse>(ownerId, `cache${search({ provider })}`, 'DELETE'),
  };
}
