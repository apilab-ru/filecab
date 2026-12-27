import {
  LIST_SYNC_ROUTES,
  listSyncPath,
  SyncOperation,
  ApiErrorCode,
  SyncErrorCode,
  SharedSignInCode,
  WebsiteMessageType,
  type AccountInfo,
  type LinkAttemptReply,
  type LinkCodeResponse,
  type LinkSuccess,
  type SharedSignInFailure,
  type WebsiteLinkSuccess,
  type WebsitePingReply,
  type ExtensionSession,
  type ExtensionLoginConfig,
} from '@filecab/contracts';
import { browser } from 'wxt/browser';
import { readSyncResponse } from '@filecab/local-library/sync-response';
import {
  AuthFailure,
  AuthFailureCode,
  AuthStage,
  authStep,
  type AuthDiagnostic,
} from './diagnostics';

import { API_ORIGIN, WEBSITE_ORIGIN, debugContext, type AuthDebugContext } from './connection';
import {
  WEBSITE_HINT_MS,
  base64url,
  connectPageUrl,
  createLinkAttempt,
  readWebsiteMessage,
  trustedWebsite,
  type LinkAttempt,
} from './shared-sign-in';

const REFRESH_KEY = 'filecab.auth.refresh';

const ACCESS_KEY = 'filecab.auth.access';

const LOGIN_KEY = 'filecab.auth.login';

/** The open extension link attempt, in trusted session storage. */
const LINK_KEY = 'filecab.auth.link';

/** The time when the website last reported a session. It only selects the sign-in path. */
const HINT_KEY = 'filecab.auth.websiteHint';

/** Set by a manual sign-out; blocks automatic sharing to the extension. */
const BLOCK_KEY = 'filecab.auth.shareBlocked';

/** A copy of the device binding account ID; the extension pages keep it current. */
const BINDING_KEY = 'filecab.auth.bindingOwner';

/** The website origins that may send website messages. */
const WEBSITE_ORIGINS = [new URL(WEBSITE_ORIGIN).origin];

/** Maps link and exchange HTTP failures to the reply codes that the website shows. */
const LINK_HTTP_CODES: Partial<Record<number, SharedSignInCode>> = {
  409: SharedSignInCode.AccountMismatch,
};

const LIBRARY_ROUTES = new Map<string, { path: string; method: 'GET' | 'POST' | 'PUT' }>([
  [SyncOperation.Snapshot, { path: 'library', method: 'GET' }],
  [SyncOperation.Pull, { path: 'replication/pull', method: 'POST' }],
  [SyncOperation.Push, { path: 'replication/push', method: 'POST' }],
  [SyncOperation.ReadUsername, { path: 'account/username', method: 'GET' }],
  [SyncOperation.SaveUsername, { path: 'account/username', method: 'PUT' }],
  [SyncOperation.CatalogMatchStatus, { path: 'library/catalog-match', method: 'GET' }],
  [SyncOperation.CatalogMatchStart, { path: 'library/catalog-match', method: 'POST' }],
  [SyncOperation.CatalogMatchStop, { path: 'library/catalog-match/stop', method: 'POST' }],
]);

const AUTH_HTTP_ERRORS: Partial<Record<number, AuthFailureCode>> = {
  401: AuthFailureCode.SessionRejected,
  404: AuthFailureCode.ApiOutdated,
  503: AuthFailureCode.ServiceUnavailable,
};

const AUTH_ACTION_STAGES: Partial<Record<string, AuthStage>> = {
  'auth.login': AuthStage.BrowserLogin,
  'auth.signIn': AuthStage.BrowserLogin,
  'auth.logout': AuthStage.Logout,
  'auth.logoutAll': AuthStage.Logout,
  'auth.deleteAccount': AuthStage.AccountDeletion,
};

/** Stores durable refresh credentials only in the trusted extension local area. */
interface StoredRefresh {
  ownerId: string;
  refreshToken: string;
}

/** Stores short-lived access credentials only in the trusted session area. */
interface StoredAccess {
  ownerId: string;
  accessToken: string;
  accessExpiresAt: string;
}

/** Returns only account state to extension pages; never includes credentials. */
export interface AuthReply {
  account: AccountInfo | null;
  error?: string;
  diagnostic?: AuthDiagnostic;
  debug?: AuthDebugContext;
}

/** Fetches API v1 endpoints with a bounded wait and only safe HTTP error metadata. */
async function authFetch(
  stage: AuthStage,
  path: string,
  init?: RequestInit,
  allowUnauthorized = false,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/api/v1/${path}`, {
      ...init,
      credentials: 'omit',
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new AuthFailure({ stage, code: AuthFailureCode.ApiUnreachable });
  }

  if (!response.ok && !(allowUnauthorized && response.status === 401)) {
    const requestId = response.headers.get('X-Correlation-ID');
    const correlationId = requestId && /^[0-9a-f-]{36}$/i.test(requestId) ? requestId : undefined;
    const code =
      stage === AuthStage.Configuration && response.status === 403
        ? AuthFailureCode.ExtensionNotAllowed
        : (AUTH_HTTP_ERRORS[response.status] ?? AuthFailureCode.HttpRejected);

    throw new AuthFailure({ stage, code, status: response.status, correlationId });
  }

  return response;
}

/** Detects a disabled provider or missing allowlist before opening an interactive window. */
async function checkConfiguration(): Promise<void> {
  await authStep(AuthStage.Configuration, async () => {
    const response = await authFetch(
      AuthStage.Configuration,
      `auth/extension/config?${new URLSearchParams({ extensionId: browser.runtime.id })}`,
    );
    const config = (await response.json()) as ExtensionLoginConfig;

    if (!config.googleEnabled)
      throw new AuthFailure({
        stage: AuthStage.Configuration,
        code: AuthFailureCode.GoogleDisabled,
      });

    if (!config.extensionAllowed)
      throw new AuthFailure({
        stage: AuthStage.Configuration,
        code: AuthFailureCode.ExtensionNotAllowed,
      });
  });
}

/** Restricts credential stores before reading or writing any authentication state. */
async function restrictStorage(): Promise<void> {
  await browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  await browser.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
}

/** Removes credentials without changing a guest or account library. */
async function clearCredentials(): Promise<void> {
  await browser.storage.local.remove(REFRESH_KEY);
  await browser.storage.session.remove([ACCESS_KEY, LOGIN_KEY, LINK_KEY]);
}

/** Tells whether the extension has a stored session; it reads no token value for replies. */
async function hasCredentials(): Promise<boolean> {
  return Boolean((await browser.storage.local.get(REFRESH_KEY))[REFRESH_KEY]);
}

/** Tells whether a manual sign-out blocks automatic sharing to the extension. */
async function sharingBlocked(): Promise<boolean> {
  return Boolean((await browser.storage.local.get(BLOCK_KEY))[BLOCK_KEY]);
}

/** Records a manual sign-out so that the website does not sign the extension in again. */
async function blockSharing(): Promise<void> {
  await browser.storage.local.set({ [BLOCK_KEY]: { blockedAt: new Date().toISOString() } });
}

/** Removes the manual sign-out block after a deliberate sign-in action. */
async function unblockSharing(): Promise<void> {
  await browser.storage.local.remove(BLOCK_KEY);
}

/** Reads the copy of the binding account ID: null for an unbound library, undefined when unknown. */
async function boundOwner(): Promise<string | null | undefined> {
  const stored = (await browser.storage.local.get(BINDING_KEY))[BINDING_KEY] as
    { ownerId: string | null } | undefined;

  return stored ? stored.ownerId : undefined;
}

/**
 * Tells whether the extension has a session that the API still accepts. A stored session that
 * the API rejects is cleared here. An unreachable API keeps the stored session as signed in.
 */
async function liveSession(): Promise<boolean> {
  if (!(await hasCredentials())) return false;

  try {
    return (await accountState()) !== null;
  } catch {
    return await hasCredentials();
  }
}

/** Tells whether the stored access token is missing or about to expire. */
async function accessExpired(): Promise<boolean> {
  const access = (await browser.storage.session.get(ACCESS_KEY))[ACCESS_KEY] as
    StoredAccess | undefined;

  return !access || Date.parse(access.accessExpiresAt) <= Date.now() + 5000;
}

/** Persists refresh state before acknowledging the new short-lived access token. */
async function storeSession(session: ExtensionSession): Promise<void> {
  await browser.storage.local.set({
    [REFRESH_KEY]: {
      ownerId: session.ownerId,
      refreshToken: session.refreshToken,
    } satisfies StoredRefresh,
  });
  await browser.storage.session.set({
    [ACCESS_KEY]: {
      ownerId: session.ownerId,
      accessToken: session.accessToken,
      accessExpiresAt: session.accessExpiresAt,
    } satisfies StoredAccess,
  });
}

/**
 * Throws when the API cannot process a refresh now. Clearing the refresh token is final, so
 * a stopped or restarting API must not cost the stored session.
 */
async function assertApiReady(): Promise<void> {
  try {
    const response = await fetch(`${API_ORIGIN}/api/v1/health/ready`, {
      credentials: 'omit',
      signal: AbortSignal.timeout(5000),
    });

    if (response.ok) return;
  } catch {
    // The API is not reachable.
  }

  throw new AuthFailure({ stage: AuthStage.Refresh, code: AuthFailureCode.ApiUnreachable });
}

/** Refreshes once with durable consumption before the network request to prevent restart replay. */
async function accessCredential(): Promise<StoredAccess | null> {
  const current = (await browser.storage.session.get(ACCESS_KEY))[ACCESS_KEY] as
    StoredAccess | undefined;

  if (current && Date.parse(current.accessExpiresAt) > Date.now() + 5000) return current;

  const refresh = (await browser.storage.local.get(REFRESH_KEY))[REFRESH_KEY] as
    StoredRefresh | undefined;

  if (!refresh) return null;

  await assertApiReady();
  await clearCredentials();
  const response = await authFetch(
    AuthStage.Refresh,
    'auth/refresh',
    {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: refresh.refreshToken }),
    },
    true,
  );

  if (response.status === 401) return null;

  if (!response.ok) throw new Error('Authentication unavailable');

  const session = (await response.json()) as ExtensionSession;

  if (session.ownerId !== refresh.ownerId) throw new Error('Account changed during refresh');

  await storeSession(session);

  return session;
}

/** Reads server-committed account state and recovers an expired or revoked access token once. */
async function accountState(): Promise<AccountInfo | null> {
  let access = await accessCredential();

  if (!access) return null;

  const request = (token: string) =>
    authFetch(
      AuthStage.Account,
      'auth/me',
      {
        credentials: 'omit',
        headers: { Authorization: `Bearer ${token}` },
      },
      true,
    );
  let response = await request(access.accessToken);

  if (response.status === 401) {
    await browser.storage.session.remove(ACCESS_KEY);
    access = await accessCredential();

    if (!access) return null;

    response = await request(access.accessToken);
  }

  if (response.status === 401) {
    await clearCredentials();

    return null;
  }

  if (!response.ok) throw new Error('Authentication unavailable');

  return response.json() as Promise<AccountInfo>;
}

/** Starts an interactive attempt-bound code flow entirely in the privileged worker. */
async function login(): Promise<AccountInfo> {
  await checkConfiguration();
  await clearCredentials();
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const attempt = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
  );
  const returnTo = browser.identity.getRedirectURL('filecab');
  const url = new URL(`${API_ORIGIN}/api/v1/auth/google/start`);
  url.search = new URLSearchParams({
    client: 'extension',
    returnTo,
    challenge,
    attempt,
  }).toString();
  await browser.storage.session.set({ [LOGIN_KEY]: { attempt, verifier } });
  try {
    const returned = await authStep(AuthStage.BrowserLogin, async () => {
      try {
        return await browser.identity.launchWebAuthFlow({ url: url.href, interactive: true });
      } catch (error) {
        if (
          error instanceof Error &&
          /user did not approve|cancelled|canceled/i.test(error.message)
        )
          throw new AuthFailure({
            stage: AuthStage.BrowserLogin,
            code: AuthFailureCode.LoginCancelled,
          });

        throw new AuthFailure({
          stage: AuthStage.BrowserLogin,
          code: AuthFailureCode.BrowserLoginFailed,
        });
      }
    });

    if (!returned)
      throw new AuthFailure({
        stage: AuthStage.BrowserLogin,
        code: AuthFailureCode.LoginCancelled,
      });

    const callback = new URL(returned);
    const expected = new URL(returnTo);
    const stored = (await browser.storage.session.get(LOGIN_KEY))[LOGIN_KEY] as
      { attempt: string; verifier: string } | undefined;

    if (
      callback.origin !== expected.origin ||
      callback.pathname !== expected.pathname ||
      callback.searchParams.get('attempt') !== attempt ||
      stored?.attempt !== attempt
    )
      throw new AuthFailure({ stage: AuthStage.Callback, code: AuthFailureCode.CallbackMismatch });

    const response = await authFetch(AuthStage.Exchange, 'auth/exchange', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: callback.searchParams.get('code'),
        attempt,
        verifier: stored.verifier,
      }),
    });

    if (!response.ok) throw new Error('Login failed');

    const session = (await response.json()) as ExtensionSession;
    await storeSession(session);
    await unblockSharing();

    return (
      (await accountState()) ?? {
        schemaVersion: 1,
        ownerId: session.ownerId,
        email: null,
        operator: false,
      }
    );
  } finally {
    await browser.storage.session.remove(LOGIN_KEY);
  }
}

/** Revokes server access before clearing only authentication state locally. */
async function logout(all: boolean): Promise<void> {
  try {
    const access = await accessCredential();

    if (!access) return;

    const response = await authFetch(
      AuthStage.Logout,
      all ? 'auth/logout-all' : 'auth/logout',
      {
        method: 'POST',
        credentials: 'omit',
        headers: { Authorization: `Bearer ${access.accessToken}` },
      },
      true,
    );

    if (!response.ok && response.status !== 401) throw new Error('Sign out failed');
  } finally {
    await clearCredentials();
    await blockSharing();
  }
}

/** Deletes the signed-in account on the server, then clears the stored credentials. */
async function deleteAccount(): Promise<void> {
  const access = await accessCredential();

  if (!access)
    throw new AuthFailure({
      stage: AuthStage.AccountDeletion,
      code: AuthFailureCode.SessionRejected,
    });

  await authFetch(AuthStage.AccountDeletion, 'account', {
    method: 'DELETE',
    credentials: 'omit',
    headers: { Authorization: `Bearer ${access.accessToken}` },
  });
  await clearCredentials();
  await blockSharing();
}

/** Returns a refusal reply for a shared sign-in step. */
function refused(code: SharedSignInCode): SharedSignInFailure {
  return { ok: false, code };
}

/** Replaces the open link attempt with a new one, unless the extension may not receive a link. */
async function openLinkAttempt(): Promise<LinkAttempt | SharedSignInFailure> {
  if (await liveSession()) return refused(SharedSignInCode.AlreadySignedIn);

  if (await sharingBlocked()) return refused(SharedSignInCode.SignInBlocked);

  // Without the binding copy the worker cannot check the account, so it shares nothing.
  if ((await boundOwner()) === undefined) return refused(SharedSignInCode.AccountMismatch);

  const link = await createLinkAttempt();
  await browser.storage.session.set({ [LINK_KEY]: link });

  return link;
}

/** Opens the connect page with a new attempt in its fragment. */
async function openConnectPage(): Promise<boolean> {
  const link = await openLinkAttempt();

  if (!('verifier' in link)) return false;

  await browser.tabs.create({ url: connectPageUrl(WEBSITE_ORIGIN, link) });

  return true;
}

/** Sends one shared sign-in request and maps failures to reply codes, without logging values. */
async function linkFetch(path: string, init: RequestInit): Promise<Response | SharedSignInCode> {
  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/api/v1/${path}`, {
      ...init,
      method: 'POST',
      credentials: 'omit',
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return SharedSignInCode.ApiUnreachable;
  }

  if (response.ok) return response;

  return LINK_HTTP_CODES[response.status] ?? SharedSignInCode.ExchangeRejected;
}

/** Redeems a website-approved code for the open attempt and stores the new extension session. */
async function completeLink(
  attempt: string,
  code: string,
): Promise<LinkSuccess | SharedSignInFailure> {
  if (await liveSession()) return refused(SharedSignInCode.AlreadySignedIn);

  if (await sharingBlocked()) return refused(SharedSignInCode.SignInBlocked);

  const stored = (await browser.storage.session.get(LINK_KEY))[LINK_KEY] as LinkAttempt | undefined;

  if (!stored || stored.attempt !== attempt || stored.expiresAt <= Date.now())
    return refused(SharedSignInCode.AttemptExpired);

  try {
    const expectedOwnerId = await boundOwner();

    if (expectedOwnerId === undefined) return refused(SharedSignInCode.AccountMismatch);

    const response = await linkFetch('auth/exchange', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        attempt,
        verifier: stored.verifier,
        ...(expectedOwnerId ? { expectedOwnerId } : {}),
      }),
    });

    // The website account cannot sign in this library: the popup must use the Google login.
    if (response === SharedSignInCode.AccountMismatch) await browser.storage.local.remove(HINT_KEY);

    if (typeof response === 'string') return refused(response);

    await storeSession((await response.json()) as ExtensionSession);

    return { ok: true };
  } finally {
    await browser.storage.session.remove(LINK_KEY);
  }
}

/** Approves a website attempt with the extension session; replies carry only the one-use code. */
async function websiteLink(
  attempt: string,
  challenge: string,
): Promise<WebsiteLinkSuccess | SharedSignInFailure> {
  if (!(await hasCredentials())) return refused(SharedSignInCode.SignedOut);

  const access = await accessCredential();

  if (!access) return refused(SharedSignInCode.SignedOut);

  const response = await linkFetch('auth/website/link', {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access.accessToken}` },
    body: JSON.stringify({ attempt, challenge }),
  });

  if (typeof response === 'string') return refused(response);

  const { code } = (await response.json()) as LinkCodeResponse;

  return { ok: true, code };
}

/** Stores or deletes the website hint. The hint only selects the popup sign-in path. */
async function recordWebsiteHint(signedIn: boolean | undefined): Promise<void> {
  if (signedIn === true)
    await browser.storage.local.set({ [HINT_KEY]: { seenAt: new Date().toISOString() } });

  if (signedIn === false) await browser.storage.local.remove(HINT_KEY);
}

/** Tells whether the website reported a session in the last 7 days. */
async function websiteHintFresh(): Promise<boolean> {
  const hint = (await browser.storage.local.get(HINT_KEY))[HINT_KEY] as
    { seenAt: string } | undefined;

  return Boolean(hint && Date.now() - Date.parse(hint.seenAt) < WEBSITE_HINT_MS);
}

/** Removes the block, then opens the connect page when the website session is known. */
async function signIn(): Promise<AccountInfo | null> {
  await unblockSharing();

  if (!(await hasCredentials()) && (await websiteHintFresh()) && (await openConnectPage()))
    return null;

  return login();
}

/** Allows the extension UI pages, including query/fragment variants used during debugging. */
function trustedPage(sender: { id?: string; url?: string }): boolean {
  if (sender.id !== browser.runtime.id || !sender.url) return false;

  try {
    const page = new URL(sender.url);
    const extension = new URL(browser.runtime.getURL('/'));

    return (
      page.protocol === extension.protocol &&
      page.host === extension.host &&
      ['/popup.html', '/full-page.html'].includes(page.pathname)
    );
  } catch {
    return false;
  }
}

/** Resolves an allowlisted library or list route. List routes need a valid provider key. */
function routeFor(
  operation: string | undefined,
  provider: string | undefined,
): { path: string; method: 'GET' | 'POST' | 'PUT' | 'DELETE' } | null {
  const library = LIBRARY_ROUTES.get(String(operation));

  if (library) return library;

  const list = LIST_SYNC_ROUTES.get(operation as SyncOperation);
  const path = list && listSyncPath(list, typeof provider === 'string' ? provider : undefined);

  return list && path ? { path, method: list.method } : null;
}

/** Fetches only library/replication routes after verifying the captured account identity. */
async function libraryRequest(message: object): Promise<unknown> {
  const input = message as {
    ownerId?: string;
    operation?: string;
    provider?: string;
    body?: unknown;
  };
  const route = routeFor(input.operation, input.provider);

  if (!route || typeof input.ownerId !== 'string') return { error: SyncErrorCode.InvalidRequest };

  const access = await accessCredential();

  if (!access || access.ownerId !== input.ownerId) return { error: SyncErrorCode.AccountChanged };

  const operation = input.operation as SyncOperation;
  const bodyless = route.method === 'GET' || input.body === undefined;
  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/api/v1/${route.path}`, {
      method: route.method,
      credentials: 'omit',
      headers: {
        Authorization: `Bearer ${access.accessToken}`,
        ...(bodyless ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(bodyless ? {} : { body: JSON.stringify(input.body) }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return {
      error: SyncErrorCode.NetworkError,
      diagnostic: { code: SyncErrorCode.NetworkError, operation },
    };
  }

  return readSyncResponse(response, operation, input.body);
}

/** Registers serialized auth operations restricted to the extension's own UI pages. */
export function registerAuthWorker(): void {
  const ready = authStep(AuthStage.Storage, restrictStorage);
  // Handle initialization failure immediately; accepted messages still receive its safe diagnostic.
  void ready.catch(() => {});
  let queue: Promise<unknown> = Promise.resolve();
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (
      !trustedPage(sender) ||
      typeof message !== 'object' ||
      message === null ||
      !('action' in message)
    )
      return;

    const action = message.action;

    if (
      ![
        'auth.status',
        'auth.login',
        'auth.signIn',
        'auth.binding',
        'auth.logout',
        'auth.logoutAll',
        'auth.deleteAccount',
        'auth.diagnostics',
        'sync.request',
      ].includes(String(action))
    )
      return;

    const stage = AUTH_ACTION_STAGES[String(action)] ?? AuthStage.Account;
    const execute = async (): Promise<unknown> => {
      await ready;

      if (action === 'sync.request') return libraryRequest(message);

      if (action === 'auth.diagnostics') {
        await checkConfiguration();

        return { account: null, debug: debugContext() };
      }

      if (action === 'auth.login') return { account: await login() };

      if (action === 'auth.signIn') return { account: await signIn() };

      if (action === 'auth.binding') {
        const ownerId = (message as { ownerId?: unknown }).ownerId;
        await browser.storage.local.set({
          [BINDING_KEY]: { ownerId: typeof ownerId === 'string' ? ownerId : null },
        });

        return { ok: true };
      }

      if (action === 'auth.logout' || action === 'auth.logoutAll') {
        await logout(action === 'auth.logoutAll');

        return { account: null };
      }

      if (action === 'auth.deleteAccount') {
        await deleteAccount();

        return { account: null };
      }

      return { account: await accountState() };
    };
    // Library requests stay serialized with auth operations but are not auth stages to log.
    let operation: Promise<unknown>;

    if (action === 'auth.diagnostics') operation = execute();
    else if (action === 'sync.request' || action === 'auth.binding')
      operation = queue.then(execute);
    else operation = queue.then(() => authStep(stage, execute));

    if (
      !['auth.status', 'auth.diagnostics', 'sync.request', 'auth.binding'].includes(
        action as string,
      )
    )
      void operation
        .then(() => browser.runtime.sendMessage({ action: 'auth.changed' }))
        .catch(() => {});

    if (action !== 'auth.diagnostics') queue = operation.catch(() => {});

    return operation.catch((error: unknown) => {
      if (action === 'sync.request') return { error: SyncErrorCode.RequestFailed };

      if (action === 'auth.binding') return { ok: false };

      const failure =
        error instanceof AuthFailure
          ? error
          : new AuthFailure({ stage, code: AuthFailureCode.HttpRejected });

      return {
        account: null,
        error: failure.message,
        diagnostic: failure.diagnostic,
        debug: debugContext(),
      };
    });
  });

  /** Runs one credential operation in the same queue as login, refresh and logout. */
  const serialize = <T>(task: () => Promise<T>): Promise<T> => {
    const operation = queue.then(async () => {
      await ready;

      return task();
    });
    queue = operation.catch(() => {});

    return operation;
  };

  browser.runtime.onMessageExternal.addListener((message: unknown, sender) => {
    if (!trustedWebsite(sender, WEBSITE_ORIGINS)) return;

    const input = readWebsiteMessage(message);

    if (input === undefined) return;

    if (input === null) return Promise.resolve(refused(SharedSignInCode.InvalidRequest));

    return handleWebsiteMessage(input, serialize).catch(() =>
      refused(SharedSignInCode.ExchangeRejected),
    );
  });

  browser.runtime.onInstalled.addListener((details) => {
    if (details.reason !== 'install') return;

    // A new installation has no device library, so its binding copy is known to be empty.
    void serialize(async () => {
      await browser.storage.local.set({ [BINDING_KEY]: { ownerId: null } });

      return openConnectPage();
    }).catch(() => {});
  });
}

/** Answers one validated website message; every credential step runs through `serialize`. */
async function handleWebsiteMessage(
  input: NonNullable<ReturnType<typeof readWebsiteMessage>>,
  serialize: <T>(task: () => Promise<T>) => Promise<T>,
): Promise<
  WebsitePingReply | LinkAttemptReply | LinkSuccess | WebsiteLinkSuccess | SharedSignInFailure
> {
  // Ping stays outside the queue, so that slow sync requests cannot hide the extension.
  if (input.type === WebsiteMessageType.Ping) {
    await recordWebsiteHint(input.websiteSignedIn);
    const signedIn = await hasCredentials();

    // Check an old session in the background, so that the next ping reports a revoked one.
    if (signedIn && (await accessExpired())) void serialize(liveSession).catch(() => {});

    return { installed: true, version: browser.runtime.getManifest().version, signedIn };
  }

  if (input.type === WebsiteMessageType.LinkRequest)
    return serialize(async () => {
      const link = await openLinkAttempt();

      return 'verifier' in link ? { attempt: link.attempt, challenge: link.challenge } : link;
    });

  if (input.type === WebsiteMessageType.Link) {
    const reply = await serialize(() =>
      authStep(AuthStage.Link, () => completeLink(input.attempt, input.code)),
    );

    if (reply.ok) void browser.runtime.sendMessage({ action: 'auth.changed' }).catch(() => {});

    return reply;
  }

  return serialize(() => websiteLink(input.attempt, input.challenge));
}
