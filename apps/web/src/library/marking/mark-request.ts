import { SyncErrorCode } from '@filecab/contracts';
import { SyncError } from '@filecab/local-library';
import { fetchOwnerRequest } from '../../auth/session';

/** The limit of one quick marking request. */
const MARK_REQUEST_TIMEOUT_MS = 15000;

/**
 * Sends a quick marking request of the signed-in owner with the `X-Filecab-Owner` precondition. A
 * failed request throws a `SyncError` with the API error code. The signal cancels the request.
 */
export async function markRequest<T>(
  ownerId: string,
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const timeout = AbortSignal.timeout(MARK_REQUEST_TIMEOUT_MS);
  const response = await fetchOwnerRequest(
    ownerId,
    path,
    method,
    body,
    signal ? AbortSignal.any([timeout, signal]) : timeout,
  );

  if (!response.ok) {
    const reply = (await response.json().catch(() => null)) as { code?: SyncErrorCode } | null;

    throw new SyncError(reply?.code ?? SyncErrorCode.RequestFailed, { status: response.status });
  }

  return (await response.json()) as T;
}
