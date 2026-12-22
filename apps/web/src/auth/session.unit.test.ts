import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const send = vi.fn();

const forgetLibrary = vi.fn(async () => {});

vi.mock('../library/library-lifecycle', () => ({ forgetLibrary }));
const lock = vi.fn(
  async (
    _name: string,
    optionsOrAction: LockOptions | ((lock: Lock | null) => Promise<unknown>),
    maybeAction?: (lock: Lock | null) => Promise<unknown>,
  ) => {
    const action = typeof optionsOrAction === 'function' ? optionsOrAction : maybeAction!;

    return action({ name: _name, mode: 'exclusive' });
  },
);

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal(
    'BroadcastChannel',
    class {
      postMessage = send;
      onmessage = null;
    },
  );
  vi.stubGlobal('navigator', { locks: { request: lock } });
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test('concurrent unauthorized requests share one refresh and use trusted cookie headers', async () => {
  const ownerId = 'fixture-owner';
  let meCalls = 0;
  const requests: RequestInit[] = [];
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (String(url).endsWith('/refresh')) {
      requests.push(init!);

      return new Response(JSON.stringify({ schemaVersion: 1, ownerId }), { status: 200 });
    }

    meCalls += 1;

    return new Response('{}', { status: 401 });
  });
  const { currentAccount } = await import('./session');
  const accounts = await Promise.all([currentAccount(), currentAccount()]);
  expect(accounts).toEqual([
    { schemaVersion: 1, ownerId },
    { schemaVersion: 1, ownerId },
  ]);
  expect(meCalls).toBe(2);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    credentials: 'include',
    headers: { 'X-Filecab-Request': '1' },
  });
});

test('re-checks /auth/me and skips refresh when another tab already rotated cookies', async () => {
  const ownerId = 'fixture-owner';
  let authorized = false;
  let refreshCalls = 0;
  lock.mockImplementationOnce(async (name, optionsOrAction, maybeAction) => {
    if (typeof optionsOrAction !== 'function' && optionsOrAction.ifAvailable)
      return maybeAction!(null);

    authorized = true;
    const action = typeof optionsOrAction === 'function' ? optionsOrAction : maybeAction!;

    return action({ name, mode: 'exclusive' });
  });
  lock.mockImplementationOnce(async (name, optionsOrAction, maybeAction) => {
    authorized = true;
    const action = typeof optionsOrAction === 'function' ? optionsOrAction : maybeAction!;

    return action({ name, mode: 'exclusive' });
  });
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (String(url).endsWith('/refresh')) {
      refreshCalls += 1;

      return new Response(JSON.stringify({ schemaVersion: 1, ownerId }), { status: 200 });
    }

    return new Response(JSON.stringify({ schemaVersion: 1, ownerId }), {
      status: authorized ? 200 : 401,
    });
  });
  const { currentAccount } = await import('./session');
  expect(await currentAccount()).toEqual({ schemaVersion: 1, ownerId });
  expect(refreshCalls).toBe(0);
});

test('returns null without extra /auth/me when refresh rejects', async () => {
  let meCalls = 0;
  let refreshCalls = 0;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (String(url).endsWith('/refresh')) {
      refreshCalls += 1;

      return new Response('{}', { status: 401 });
    }

    meCalls += 1;

    return new Response('{}', { status: 401 });
  });
  const { currentAccount } = await import('./session');
  expect(await currentAccount()).toBeNull();
  expect(meCalls).toBe(1);
  expect(refreshCalls).toBe(1);
});

test('changing accounts removes prior private query and mutation caches', async () => {
  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response(JSON.stringify({ schemaVersion: 1, ownerId: 'first' })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ schemaVersion: 1, ownerId: 'second' })));
  const { currentAccount, queryClient } = await import('./session');
  await currentAccount();
  queryClient.setQueryData(['library', 'first'], ['private-entry']);
  await currentAccount();
  expect(queryClient.getQueryData(['library', 'first'])).toBeUndefined();
  expect(send).toHaveBeenLastCalledWith({ ownerId: 'second' });
  queryClient.clear();
});

test('logout cancels account caches, deletes the website library and never writes credentials to browser storage', async () => {
  const setItem = vi.fn();
  vi.stubGlobal('localStorage', { setItem, getItem: () => null, removeItem: vi.fn() });
  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response(JSON.stringify({ schemaVersion: 1, ownerId: 'first' })))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  const { logout, queryClient } = await import('./session');
  queryClient.setQueryData(['library', 'first'], ['private-entry']);
  await logout();
  expect(queryClient.getQueryData(['library', 'first'])).toBeUndefined();
  expect(queryClient.getQueryData(['account'])).toBeNull();
  // Only the sign-out block, a flag and a time, goes to storage.
  expect(setItem.mock.calls).toEqual([
    ['filecab.sign-in-block', expect.stringMatching(/^\{"blocked":true,"at":\d+\}$/)],
  ]);
  expect(send).toHaveBeenLastCalledWith({ ownerId: null });
  expect(forgetLibrary).toHaveBeenCalledTimes(1);
});
