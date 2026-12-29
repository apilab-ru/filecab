import type { AccountInfo } from '@filecab/contracts';
import { QueryClient } from '@tanstack/react-query';
import { forgetLibrary } from '../library/library-lifecycle';
import { clearSignInBlock, setSignInBlock } from '../shared-sign-in/sign-in-block';

export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

export const API_ORIGIN = import.meta.env.VITE_API_ORIGIN ?? 'http://127.0.0.1:3001';

const authEvents =
  typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('filecab-auth');

let refresh: Promise<AccountInfo | null> | null = null;

let knownOwner: string | null | undefined;

let redirecting = false;

/** Tells whether this page is leaving for the Google sign-in. */
export function redirectingToLogin(): boolean {
  return redirecting;
}

/** Cancels private requests before removing every account-scoped query and mutation. */
export async function clearAccountCache(broadcast = true): Promise<void> {
  await queryClient.cancelQueries();
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'account' });
  queryClient.getMutationCache().clear();
  queryClient.setQueryData(['account'], null);

  if (broadcast) {
    knownOwner = null;
    authEvents?.postMessage({ ownerId: null });
  }
}

if (authEvents)
  authEvents.onmessage = (event: MessageEvent<{ ownerId: string | null }>) => {
    if (event.data.ownerId === knownOwner) return;

    knownOwner = event.data.ownerId;
    void clearAccountCache(false)
      .then(() =>
        queryClient.fetchQuery({
          queryKey: ['account'],
          queryFn: ({ signal }) => currentAccount(signal),
        }),
      )
      .catch(() => {});
  };

/** Reads an account response, treating 401 as signed out and other errors as unavailable. */
async function readAccountResponse(response: Response): Promise<AccountInfo | null> {
  if (response.status === 401) return null;

  if (!response.ok) throw new Error('Account service unavailable');

  return (await response.json()) as AccountInfo;
}

/** Rotates website cookies, re-checking `/auth/me` only after waiting behind another tab. */
async function rotateSession(waited: boolean): Promise<AccountInfo | null> {
  if (waited) {
    // A different tab may already have rotated the shared cookies while this one waited.
    const current = await fetch(`${API_ORIGIN}/api/v1/auth/me`, { credentials: 'include' });

    if (current.status !== 401) return readAccountResponse(current);
  }

  const response = await fetch(`${API_ORIGIN}/api/v1/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-Filecab-Request': '1' },
    body: '{}',
  });

  return readAccountResponse(response);
}

/** Serializes website cookie rotation across tabs without extra `/auth/me` calls when uncontended. */
async function refreshAccount(): Promise<AccountInfo | null> {
  if (!navigator.locks) return rotateSession(false);

  let refreshed: AccountInfo | null | undefined;
  await navigator.locks.request('filecab-session-refresh', { ifAvailable: true }, async (lock) => {
    if (lock) refreshed = await rotateSession(false);
  });

  if (refreshed !== undefined) return refreshed;

  return navigator.locks.request('filecab-session-refresh', () => rotateSession(true));
}

/** Reads the current website account using HttpOnly access and serialized cookie refresh. */
export async function currentAccount(signal?: AbortSignal): Promise<AccountInfo | null> {
  const response = await fetch(`${API_ORIGIN}/api/v1/auth/me`, {
    credentials: 'include',
    signal,
  });
  let account: AccountInfo | null;

  if (response.status === 401) {
    if (!refresh)
      refresh = refreshAccount().finally(() => {
        refresh = null;
      });

    account = await refresh;
  } else {
    account = await readAccountResponse(response);
  }

  signal?.throwIfAborted();
  const ownerId = account?.ownerId ?? null;

  if (ownerId !== knownOwner) {
    const previous = knownOwner;
    knownOwner = ownerId;

    if (previous !== undefined) {
      await queryClient.cancelQueries({ predicate: (query) => query.queryKey[0] !== 'account' });
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'account' });
      queryClient.getMutationCache().clear();
    }

    authEvents?.postMessage({ ownerId });
  }

  return account;
}

/** Sends a request with the current website session and verifies the expected owner. */
export async function fetchOwnerRequest(
  ownerId: string,
  path: string,
  method: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  const current = await currentAccount(signal);

  if (current?.ownerId !== ownerId) throw new Error('Account changed');

  return fetch(`${API_ORIGIN}/api/v1${path}`, {
    method,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Filecab-Request': '1',
      'X-Filecab-Owner': ownerId,
    },
    signal,
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
}

/** Clears old account caches before navigating to the browser-bound Google flow. */
export async function login(returnPath = '/'): Promise<void> {
  // A started sign-in removes the block of the last manual sign-out.
  clearSignInBlock();
  // The signed-out cache must not start a shared sign-in while the page leaves.
  redirecting = true;
  await clearAccountCache();
  const url = new URL(`${API_ORIGIN}/api/v1/auth/google/start`);
  url.search = new URLSearchParams({
    client: 'website',
    returnTo: `${location.origin}${returnPath}`,
  }).toString();
  location.assign(url.href);
}

/** Revokes the current website session, clears account caches and deletes the website library. */
export async function logout(all = false): Promise<void> {
  // Set the block first, so that no tab takes the extension session during the sign-out.
  const restoreBlock = setSignInBlock();

  try {
    const account = await currentAccount();

    if (account) {
      const response = await fetch(`${API_ORIGIN}/api/v1/auth/${all ? 'logout-all' : 'logout'}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Filecab-Request': '1' },
      });

      if (!response.ok) throw new Error('Sign out failed; please retry');
    }
  } catch (error) {
    restoreBlock();

    throw error;
  }

  await clearAccountCache();
  // A manual sign-out deletes the website library. A session that ends elsewhere only locks it.
  await forgetLibrary();
}

/** Deletes the signed-in account on the server, clears account caches and the website library. */
export async function deleteAccount(): Promise<void> {
  const account = await currentAccount();

  if (!account) throw new Error('Not signed in');

  const restoreBlock = setSignInBlock();

  try {
    const response = await fetchOwnerRequest(account.ownerId, '/account', 'DELETE');

    if (!response.ok) throw new Error('Account deletion failed');
  } catch (error) {
    restoreBlock();

    throw error;
  }

  await clearAccountCache();
  await forgetLibrary();
}
