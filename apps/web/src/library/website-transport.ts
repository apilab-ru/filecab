import { SyncErrorCode, SyncOperation } from '@filecab/contracts';
import { SyncError, type SyncRequest } from '@filecab/local-library';
import { readSyncResponse } from '@filecab/local-library/sync-response';
import { API_ORIGIN, currentAccount } from '../auth/session';

const ROUTES: Record<
  SyncOperation.Snapshot | SyncOperation.Pull | SyncOperation.Push,
  { path: string; method: 'GET' | 'POST'; timeout: number }
> = {
  // The snapshot holds the complete library, so it gets more time than a replication batch.
  [SyncOperation.Snapshot]: { path: 'library', method: 'GET', timeout: 60000 },
  [SyncOperation.Pull]: { path: 'replication/pull', method: 'POST', timeout: 10000 },
  [SyncOperation.Push]: { path: 'replication/push', method: 'POST', timeout: 10000 },
};

/** Sends one replication request with the session cookies, the owner and the CSRF header. */
async function send(
  ownerId: string,
  operation: keyof typeof ROUTES,
  body: unknown,
): Promise<Response> {
  const route = ROUTES[operation];
  const bodyless = route.method === 'GET' || body === undefined;
  try {
    return await fetch(`${API_ORIGIN}/api/v1/${route.path}`, {
      method: route.method,
      credentials: 'include',
      headers: {
        'X-Filecab-Request': '1',
        'X-Filecab-Owner': ownerId,
        ...(bodyless ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(bodyless ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(route.timeout),
    });
  } catch {
    throw new SyncError(SyncErrorCode.NetworkError, { operation });
  }
}

/**
 * Sends a replication request of the website library directly to the API. An expired access
 * cookie gets one session refresh. The request repeats only for the same owner.
 */
export const websiteSyncRequest: SyncRequest = async <T>(
  ownerId: string,
  operation: keyof typeof ROUTES,
  body?: unknown,
): Promise<T> => {
  let response = await send(ownerId, operation, body);

  if (response.status === 401) {
    const account = await currentAccount().catch(() => null);

    if (account?.ownerId !== ownerId)
      throw new SyncError(SyncErrorCode.AccountChanged, { operation, status: 401 });

    response = await send(ownerId, operation, body);
  }

  const reply = await readSyncResponse<T>(response, operation, body);

  if (reply.error) {
    const { code: _code, ...diagnostic } = reply.diagnostic ?? { code: reply.error };

    throw new SyncError(reply.error, diagnostic);
  }

  return reply.data as T;
};
