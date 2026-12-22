import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const local: Record<string, unknown> = {};
  const session: Record<string, unknown> = {};
  const area = (data: Record<string, unknown>) => ({
    setAccessLevel: vi.fn(async () => {}),
    get: vi.fn(async (keys: string | string[]) =>
      Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
    ),
    set: vi.fn(async (value: object) => {
      Object.assign(data, value);
    }),
    remove: vi.fn(async (keys: string | string[]) => {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key];
    }),
  });
  const browser = {
    storage: { local: area(local), session: area(session) },
    runtime: {
      id: 'fixture',
      getURL: (path: string) => `chrome-extension://fixture${path}`,
      onMessage: { addListener: vi.fn() },
      onMessageExternal: { addListener: vi.fn() },
      onInstalled: { addListener: vi.fn() },
      getManifest: () => ({ version: '1.2.3' }),
      sendMessage: vi.fn(async () => {}),
    },
    tabs: { create: vi.fn(async (_input: { url: string }) => ({})) },
    identity: {
      getRedirectURL: () => 'https://fixture.chromiumapp.org/filecab',
      launchWebAuthFlow: vi.fn<(input: { url: string }) => Promise<string>>(),
    },
  };

  return { local, session, browser };
});

vi.mock('wxt/browser', () => ({ browser: mocks.browser }));

const tokens = {
  schemaVersion: 1,
  ownerId: 'fixture-owner',
  accessToken: 'private-access',
  refreshToken: 'private-refresh',
  accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
  sessionExpiresAt: new Date(Date.now() + 2592000000).toISOString(),
};

const sender = { id: 'fixture', url: 'chrome-extension://fixture/popup.html' };

type MessageHandler = (
  message: unknown,
  sender: { id: string; url: string },
) => Promise<unknown> | undefined;

/** Initializes an isolated worker against mocked trusted and untrusted browser contexts. */
async function worker(): Promise<MessageHandler> {
  const { registerAuthWorker } = await import('./worker');
  registerAuthWorker();

  return mocks.browser.runtime.onMessage.addListener.mock.calls.at(-1)![0] as MessageHandler;
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  for (const data of [mocks.local, mocks.session])
    for (const key of Object.keys(data)) delete data[key];
  vi.stubGlobal('fetch', vi.fn());
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

test('content scripts cannot start login or receive credentials; storage is restricted', async () => {
  const handler = await worker();
  expect(
    handler({ action: 'auth.login' }, { id: 'fixture', url: 'https://example.com/' }),
  ).toBeUndefined();
  await handler({ action: 'auth.status' }, sender);
  expect(mocks.browser.identity.launchWebAuthFlow).not.toHaveBeenCalled();
  expect(mocks.browser.storage.local.setAccessLevel).toHaveBeenCalledWith({
    accessLevel: 'TRUSTED_CONTEXTS',
  });
  expect(mocks.browser.storage.session.setAccessLevel).toHaveBeenCalledWith({
    accessLevel: 'TRUSTED_CONTEXTS',
  });
});

test('simultaneous UI requests serialize refresh and receive only account state', async () => {
  mocks.local['filecab.auth.refresh'] = { ownerId: tokens.ownerId, refreshToken: 'old-refresh' };
  let refreshes = 0;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (String(url).endsWith('/refresh')) {
      refreshes++;

      return new Response(JSON.stringify(tokens));
    }

    return new Response(JSON.stringify({ schemaVersion: 1, ownerId: tokens.ownerId }));
  });
  const handler = await worker();
  const replies = await Promise.all([
    handler({ action: 'auth.status' }, sender),
    handler({ action: 'auth.status' }, sender),
  ]);
  expect(refreshes).toBe(1);
  expect(replies).toEqual([
    { account: { schemaVersion: 1, ownerId: tokens.ownerId } },
    { account: { schemaVersion: 1, ownerId: tokens.ownerId } },
  ]);
  expect(JSON.stringify(replies)).not.toContain(tokens.refreshToken);
  expect(mocks.session['filecab.auth.access']).toHaveProperty('accessToken', tokens.accessToken);
});

test('uncertain refresh outcomes consume local credentials before sending and cannot replay after restart', async () => {
  mocks.local['filecab.auth.refresh'] = { ownerId: tokens.ownerId, refreshToken: 'old-refresh' };
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (String(url).endsWith('/health/ready')) return Response.json({ status: 'ok' });

    expect(mocks.local['filecab.auth.refresh']).toBeUndefined();
    expect(mocks.session['filecab.auth.access']).toBeUndefined();
    throw new Error('private-server-payload');
  });
  let handler = await worker();
  expect(await handler({ action: 'auth.status' }, sender)).toMatchObject({
    account: null,
    diagnostic: { stage: 'refresh', code: 'API_UNREACHABLE' },
  });
  handler = await worker();
  expect(await handler({ action: 'auth.status' }, sender)).toEqual({ account: null });
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('a stopped API keeps the refresh credential for the next attempt', async () => {
  mocks.local['filecab.auth.refresh'] = { ownerId: tokens.ownerId, refreshToken: 'old-refresh' };
  vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'));
  let handler = await worker();
  expect(await handler({ action: 'auth.status' }, sender)).toMatchObject({
    account: null,
    diagnostic: { stage: 'refresh', code: 'API_UNREACHABLE' },
  });
  expect(mocks.local['filecab.auth.refresh']).toHaveProperty('refreshToken', 'old-refresh');
  expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).toEqual([
    expect.stringMatching(/\/health\/ready$/),
  ]);

  // After the restart, the same credential refreshes the session.
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (String(url).endsWith('/health/ready')) return Response.json({ status: 'ok' });

    if (String(url).endsWith('/refresh')) return Response.json(tokens);

    return Response.json({ schemaVersion: 1, ownerId: tokens.ownerId });
  });
  handler = await worker();
  expect(await handler({ action: 'auth.status' }, sender)).toMatchObject({
    account: { ownerId: tokens.ownerId },
  });
  expect(mocks.local['filecab.auth.refresh']).toHaveProperty('refreshToken', tokens.refreshToken);
});

test('interactive login binds the callback attempt and never puts reusable tokens in the launch URL', async () => {
  mocks.browser.identity.launchWebAuthFlow.mockImplementation(async ({ url }) => {
    const launch = new URL(url);
    expect(launch.searchParams.has('verifier')).toBe(false);
    expect(launch.searchParams.has('refreshToken')).toBe(false);

    return `https://fixture.chromiumapp.org/filecab?${new URLSearchParams({ attempt: launch.searchParams.get('attempt')!, code: 'one-use-code' })}`;
  });
  vi.mocked(fetch).mockImplementation(async (_url, init) => {
    if (String(_url).includes('/extension/config?'))
      return new Response(
        JSON.stringify({ schemaVersion: 1, googleEnabled: true, extensionAllowed: true }),
      );

    if (String(_url).endsWith('/auth/me'))
      return Response.json({
        schemaVersion: 1,
        ownerId: tokens.ownerId,
        email: 'owner@example.test',
      });

    const body = JSON.parse(String(init?.body)) as {
      code: string;
      verifier: string;
      attempt: string;
    };
    const stored = mocks.session['filecab.auth.login'] as { attempt: string; verifier: string };
    expect(body.verifier).toBe(stored.verifier);
    expect(body.attempt).toBe(stored.attempt);

    return new Response(JSON.stringify(tokens));
  });
  const handler = await worker();
  expect(await handler({ action: 'auth.login' }, sender)).toEqual({
    account: { schemaVersion: 1, ownerId: tokens.ownerId, email: 'owner@example.test' },
  });
  expect(mocks.session['filecab.auth.login']).toBeUndefined();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('missing extension allowlist is diagnosed before opening Google and preserves credentials', async () => {
  mocks.local['filecab.auth.refresh'] = {
    ownerId: tokens.ownerId,
    refreshToken: tokens.refreshToken,
  };
  vi.mocked(fetch).mockResolvedValue(
    new Response(
      JSON.stringify({ schemaVersion: 1, googleEnabled: true, extensionAllowed: false }),
    ),
  );
  const handler = await worker();
  const reply = await handler({ action: 'auth.login' }, sender);
  expect(reply).toMatchObject({
    account: null,
    diagnostic: { stage: 'configuration', code: 'EXTENSION_NOT_ALLOWED' },
    debug: { extensionOrigin: 'chrome-extension://fixture' },
  });
  expect(mocks.browser.identity.launchWebAuthFlow).not.toHaveBeenCalled();
  expect(mocks.local['filecab.auth.refresh']).toHaveProperty('refreshToken', tokens.refreshToken);
  expect(JSON.stringify(reply)).not.toContain(tokens.refreshToken);
});

test('exchange rejection reports HTTP status and request ID without logging response or browser URLs', async () => {
  const requestId = '11111111-1111-4111-8111-111111111111';
  mocks.browser.identity.launchWebAuthFlow.mockImplementation(async ({ url }) => {
    const launch = new URL(url);

    return `https://fixture.chromiumapp.org/filecab?${new URLSearchParams({ attempt: launch.searchParams.get('attempt')!, code: 'private-one-use-code' })}`;
  });
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (String(url).includes('/extension/config?'))
      return new Response(
        JSON.stringify({ schemaVersion: 1, googleEnabled: true, extensionAllowed: true }),
      );

    return new Response('private-server-secret', {
      status: 401,
      headers: { 'X-Correlation-ID': requestId },
    });
  });
  const handler = await worker();
  const reply = await handler({ action: 'auth.login' }, sender);
  expect(reply).toMatchObject({
    diagnostic: {
      stage: 'exchange',
      code: 'SESSION_REJECTED',
      status: 401,
      correlationId: requestId,
    },
  });
  const logs = JSON.stringify(vi.mocked(console.info).mock.calls);
  for (const value of [
    'private-server-secret',
    'private-one-use-code',
    'code_challenge',
    'verifier',
  ])
    expect(logs).not.toContain(value);
});

test('trusted UI query variants can run diagnostics while content-script contexts remain rejected', async () => {
  vi.mocked(fetch).mockResolvedValue(
    new Response(JSON.stringify({ schemaVersion: 1, googleEnabled: true, extensionAllowed: true })),
  );
  const handler = await worker();
  expect(
    await handler(
      { action: 'auth.diagnostics' },
      { ...sender, url: sender.url + '?debug=1#details' },
    ),
  ).toMatchObject({
    account: null,
    debug: { extensionId: 'fixture', apiOrigin: 'http://127.0.0.1:3001' },
  });
  expect(
    handler({ action: 'auth.diagnostics' }, { ...sender, url: 'https://fixture/popup.html' }),
  ).toBeUndefined();
});

test('replication requests are owner-bound, route-allowlisted and unavailable to content scripts', async () => {
  mocks.session['filecab.auth.access'] = {
    ownerId: tokens.ownerId,
    accessToken: tokens.accessToken,
    accessExpiresAt: tokens.accessExpiresAt,
  };
  vi.mocked(fetch).mockResolvedValue(
    new Response(JSON.stringify({ schemaVersion: 1, conflicts: [] })),
  );
  const handler = await worker();
  const message = {
    action: 'sync.request',
    ownerId: tokens.ownerId,
    operation: 'push',
    body: { schemaVersion: 1, rows: [] },
  };
  expect(handler(message, { id: 'fixture', url: 'https://example.com/' })).toBeUndefined();
  expect(await handler({ ...message, ownerId: 'another-owner' }, sender)).toEqual({
    error: 'ACCOUNT_CHANGED',
  });
  expect(await handler({ ...message, operation: '../auth/refresh' }, sender)).toEqual({
    error: 'INVALID_REQUEST',
  });
  expect(await handler({ ...message, operation: 'constructor' }, sender)).toEqual({
    error: 'INVALID_REQUEST',
  });
  expect(fetch).not.toHaveBeenCalled();
  const result = await handler(message, sender);
  expect(result).toEqual({ data: { schemaVersion: 1, conflicts: [] } });
  expect(JSON.stringify(result)).not.toContain(tokens.accessToken);
  expect(fetch).toHaveBeenCalledWith(
    expect.stringContaining('/api/v1/replication/push'),
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: `Bearer ${tokens.accessToken}` }),
    }),
  );
  await handler({ action: 'auth.logout' }, sender);
  vi.mocked(fetch).mockClear();
  expect(await handler(message, sender)).toEqual({ error: 'ACCOUNT_CHANGED' });
  expect(fetch).not.toHaveBeenCalled();
});

test('account deletion keeps credentials after a server failure and clears them after success', async () => {
  const access = {
    ownerId: tokens.ownerId,
    accessToken: tokens.accessToken,
    accessExpiresAt: tokens.accessExpiresAt,
  };
  mocks.session['filecab.auth.access'] = access;
  mocks.local['filecab.auth.refresh'] = {
    ownerId: tokens.ownerId,
    refreshToken: tokens.refreshToken,
  };
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 }));
  const handler = await worker();
  expect(
    handler({ action: 'auth.deleteAccount' }, { id: 'fixture', url: 'https://example.com/' }),
  ).toBeUndefined();
  expect(await handler({ action: 'auth.deleteAccount' }, sender)).toMatchObject({
    account: null,
    diagnostic: { stage: 'account-deletion', status: 503 },
  });
  expect(mocks.session['filecab.auth.access']).toEqual(access);
  expect(mocks.local['filecab.auth.refresh']).toBeDefined();

  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 204 }));
  expect(await handler({ action: 'auth.deleteAccount' }, sender)).toEqual({ account: null });
  expect(fetch).toHaveBeenLastCalledWith(
    expect.stringMatching(/\/api\/v1\/account$/),
    expect.objectContaining({
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    }),
  );
  expect(mocks.session['filecab.auth.access']).toBeUndefined();
  expect(mocks.local['filecab.auth.refresh']).toBeUndefined();
});

test('list requests need a valid provider key and build only allowlisted paths', async () => {
  mocks.session['filecab.auth.access'] = {
    ownerId: tokens.ownerId,
    accessToken: tokens.accessToken,
    accessExpiresAt: tokens.accessExpiresAt,
  };
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ jobId: 'job' })));
  const handler = await worker();
  const message = {
    action: 'sync.request',
    ownerId: tokens.ownerId,
    operation: 'list-sync-export',
    provider: 'shikimori',
  };
  for (const provider of [undefined, '../auth', 'Shikimori', 'a/b'])
    expect(await handler({ ...message, provider }, sender)).toEqual({ error: 'INVALID_REQUEST' });

  expect(fetch).not.toHaveBeenCalled();
  expect(await handler(message, sender)).toEqual({ data: { jobId: 'job' } });
  expect(fetch).toHaveBeenCalledWith(
    expect.stringMatching(/\/api\/v1\/list-sync\/shikimori\/export$/),
    expect.objectContaining({ method: 'POST' }),
  );
});

test.each([
  [400, 'VALIDATION_ERROR'],
  [401, 'ACCOUNT_CHANGED'],
  [403, 'FORBIDDEN'],
  [404, 'API_OUTDATED'],
  [413, 'PAYLOAD_TOO_LARGE'],
  [429, 'RATE_LIMITED'],
  [500, 'SERVER_ERROR'],
  [503, 'SERVICE_UNAVAILABLE'],
])(
  'replication HTTP %s keeps safe status and request ID even when the response is not JSON',
  async (status, code) => {
    const requestId = '10000000-0000-4000-8000-000000000001';
    mocks.session['filecab.auth.access'] = {
      ownerId: tokens.ownerId,
      accessToken: tokens.accessToken,
      accessExpiresAt: tokens.accessExpiresAt,
    };
    vi.mocked(fetch).mockResolvedValue(
      new Response('private upstream response', {
        status,
        headers: { 'X-Correlation-ID': requestId },
      }),
    );
    const handler = await worker();
    const reply = await handler(
      {
        action: 'sync.request',
        ownerId: tokens.ownerId,
        operation: 'pull',
        body: { schemaVersion: 1, checkpoint: null, limit: 1 },
      },
      sender,
    );
    expect(reply).toEqual({
      error: code,
      diagnostic: { code, operation: 'pull', status, correlationId: requestId },
    });
    expect(JSON.stringify(reply)).not.toContain('private');
  },
);

test('database outage is diagnosed before browser login and preserves existing credentials', async () => {
  mocks.local['filecab.auth.refresh'] = {
    ownerId: tokens.ownerId,
    refreshToken: tokens.refreshToken,
  };
  vi.mocked(fetch).mockResolvedValue(new Response('private database detail', { status: 503 }));
  const handler = await worker();
  const reply = await handler({ action: 'auth.login' }, sender);
  expect(reply).toMatchObject({
    account: null,
    diagnostic: { stage: 'configuration', code: 'SERVICE_UNAVAILABLE', status: 503 },
  });
  expect(mocks.browser.identity.launchWebAuthFlow).not.toHaveBeenCalled();
  expect(mocks.local['filecab.auth.refresh']).toHaveProperty('refreshToken', tokens.refreshToken);
  expect(JSON.stringify(reply)).not.toContain('private database detail');
  expect(JSON.stringify(reply)).not.toContain(tokens.refreshToken);
});

type ExternalHandler = (
  message: unknown,
  sender: { id?: string; origin?: string; url?: string },
) => Promise<unknown> | undefined;

const website = { origin: 'http://127.0.0.1:5173', url: 'http://127.0.0.1:5173/library/anime' };

/** Initializes the worker and returns its website message handler. */
async function external(): Promise<{ handler: MessageHandler; site: ExternalHandler }> {
  const handler = await worker();
  const site = mocks.browser.runtime.onMessageExternal.addListener.mock.calls.at(-1)![0];

  return { handler, site: site as ExternalHandler };
}

/** Stores a signed-in extension session in the mocked trusted areas. */
function signedIn(): void {
  mocks.local['filecab.auth.refresh'] = { ownerId: tokens.ownerId, refreshToken: 'stored-refresh' };
  mocks.session['filecab.auth.access'] = {
    ownerId: tokens.ownerId,
    accessToken: tokens.accessToken,
    accessExpiresAt: tokens.accessExpiresAt,
  };
}

test('website messages need an allowlisted web page origin and a known type', async () => {
  const { site } = await external();
  expect(await site({ type: 'filecab.ping', extra: 'ignored' }, website)).toEqual({
    installed: true,
    version: '1.2.3',
    signedIn: false,
  });
  expect(await site({ type: 'filecab.ping' }, { url: website.url })).toMatchObject({
    installed: true,
  });
  expect(site({ type: 'filecab.ping' }, { origin: 'https://attacker.example' })).toBeUndefined();
  expect(site({ type: 'filecab.ping' }, { ...website, id: 'other-extension' })).toBeUndefined();
  expect(site({ type: 'filecab.ping' }, {})).toBeUndefined();
  expect(site({ type: 'filecab.ping' }, { url: 'not a url' })).toBeUndefined();
  expect(site({ type: 'filecab.unknown' }, website)).toBeUndefined();
  expect(await site({ type: 'filecab.link', attempt: 'short', code: 'x' }, website)).toEqual({
    ok: false,
    code: 'invalid-request',
  });
});

test('extension link redeems the open attempt with the stored verifier and the bound owner', async () => {
  mocks.local['filecab.auth.bindingOwner'] = { ownerId: tokens.ownerId };
  const { site } = await external();
  const link = (await site({ type: 'filecab.link-request' }, website)) as {
    attempt: string;
    challenge: string;
  };
  expect(Object.keys(link).sort()).toEqual(['attempt', 'challenge']);
  const stored = mocks.session['filecab.auth.link'] as { verifier: string };
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    expect(String(url)).toMatch(/\/auth\/exchange$/);
    expect(JSON.parse(String(init?.body))).toEqual({
      code: 'c'.repeat(43),
      attempt: link.attempt,
      verifier: stored.verifier,
      expectedOwnerId: tokens.ownerId,
    });

    return Response.json(tokens);
  });
  const reply = await site(
    { type: 'filecab.link', attempt: link.attempt, code: 'c'.repeat(43) },
    website,
  );
  expect(reply).toEqual({ ok: true });
  expect(JSON.stringify(reply)).not.toContain(tokens.accessToken);
  expect(mocks.local['filecab.auth.refresh']).toHaveProperty('refreshToken', tokens.refreshToken);
  expect(mocks.session['filecab.auth.link']).toBeUndefined();
  await vi.waitFor(() =>
    expect(mocks.browser.runtime.sendMessage).toHaveBeenCalledWith({ action: 'auth.changed' }),
  );
});

test('only the newest unexpired attempt can complete a link', async () => {
  mocks.local['filecab.auth.bindingOwner'] = { ownerId: null };
  const { site } = await external();
  const first = (await site({ type: 'filecab.link-request' }, website)) as { attempt: string };
  const second = (await site({ type: 'filecab.link-request' }, website)) as { attempt: string };
  const code = 'c'.repeat(43);
  expect(await site({ type: 'filecab.link', attempt: first.attempt, code }, website)).toEqual({
    ok: false,
    code: 'attempt-expired',
  });
  (mocks.session['filecab.auth.link'] as { expiresAt: number }).expiresAt = Date.now() - 1;
  expect(await site({ type: 'filecab.link', attempt: second.attempt, code }, website)).toEqual({
    ok: false,
    code: 'attempt-expired',
  });
  expect(fetch).not.toHaveBeenCalled();
});

test('a signed-in extension ignores links from every account', async () => {
  signedIn();
  const { site } = await external();
  expect(await site({ type: 'filecab.link-request' }, website)).toEqual({
    ok: false,
    code: 'already-signed-in',
  });
  expect(
    await site({ type: 'filecab.link', attempt: 'a'.repeat(43), code: 'c'.repeat(43) }, website),
  ).toEqual({ ok: false, code: 'already-signed-in' });
  expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).not.toContainEqual(
    expect.stringMatching(/exchange$/),
  );
});

test('an account mismatch stores no session and sends the next popup sign-in to Google', async () => {
  mocks.local['filecab.auth.bindingOwner'] = { ownerId: 'bound-owner' };
  mocks.local['filecab.auth.websiteHint'] = { seenAt: new Date().toISOString() };
  const { site } = await external();
  const link = (await site({ type: 'filecab.link-request' }, website)) as { attempt: string };
  vi.mocked(fetch).mockResolvedValue(Response.json({ code: 'CONFLICT' }, { status: 409 }));
  expect(
    await site({ type: 'filecab.link', attempt: link.attempt, code: 'c'.repeat(43) }, website),
  ).toEqual({ ok: false, code: 'account-mismatch' });
  expect(mocks.local['filecab.auth.refresh']).toBeUndefined();
  expect(mocks.local['filecab.auth.websiteHint']).toBeUndefined();
});

test('without a known binding the worker shares nothing', async () => {
  const { site } = await external();
  expect(await site({ type: 'filecab.link-request' }, website)).toEqual({
    ok: false,
    code: 'account-mismatch',
  });
  expect(mocks.session['filecab.auth.link']).toBeUndefined();
});

test('a session that the API revoked does not block a link', async () => {
  mocks.local['filecab.auth.bindingOwner'] = { ownerId: null };
  mocks.local['filecab.auth.refresh'] = { ownerId: tokens.ownerId, refreshToken: 'revoked' };
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (String(url).endsWith('/health/ready')) return Response.json({ status: 'ok' });

    return Response.json({ code: 'UNAUTHORIZED' }, { status: 401 });
  });
  const { site } = await external();
  expect(await site({ type: 'filecab.ping' }, website)).toMatchObject({ signedIn: true });
  expect(await site({ type: 'filecab.link-request' }, website)).toEqual({
    attempt: expect.any(String),
    challenge: expect.any(String),
  });
  expect(await site({ type: 'filecab.ping' }, website)).toMatchObject({ signedIn: false });
});

test('a manual sign-out blocks links until the user signs in from the popup', async () => {
  signedIn();
  mocks.local['filecab.auth.bindingOwner'] = { ownerId: null };
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));
  const { handler, site } = await external();
  await handler({ action: 'auth.logout' }, sender);
  expect(await site({ type: 'filecab.link-request' }, website)).toEqual({
    ok: false,
    code: 'sign-in-blocked',
  });
  await site({ type: 'filecab.ping', websiteSignedIn: true }, website);
  expect(await handler({ action: 'auth.signIn' }, sender)).toEqual({ account: null });
  expect(mocks.browser.identity.launchWebAuthFlow).not.toHaveBeenCalled();
  const opened = new URL(vi.mocked(mocks.browser.tabs.create).mock.calls[0]![0].url);
  expect(opened.pathname).toBe('/connect-extension');
  expect(opened.search).toBe('');
  expect([...new URLSearchParams(opened.hash.slice(1)).keys()]).toEqual(['attempt', 'challenge']);
  expect(mocks.local['filecab.auth.shareBlocked']).toBeUndefined();
});

test('website link gives only a one-use code and needs an extension session', async () => {
  const { site } = await external();
  const request = {
    type: 'filecab.website-link',
    attempt: 'a'.repeat(43),
    challenge: 'b'.repeat(43),
  };
  expect(await site(request, website)).toEqual({ ok: false, code: 'signed-out' });
  signedIn();
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    expect(String(url)).toMatch(/\/auth\/website\/link$/);
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${tokens.accessToken}`);

    return Response.json({ code: 'w'.repeat(43) });
  });
  const reply = await site(request, website);
  expect(reply).toEqual({ ok: true, code: 'w'.repeat(43) });
  expect(JSON.stringify(reply)).not.toContain(tokens.accessToken);
});

test('a link waits for a running refresh and then sees the refreshed session', async () => {
  mocks.local['filecab.auth.refresh'] = { ownerId: tokens.ownerId, refreshToken: 'old-refresh' };
  let finishRefresh!: () => void;
  vi.mocked(fetch).mockImplementation(async (url) => {
    if (String(url).endsWith('/health/ready')) return Response.json({ status: 'ok' });

    if (String(url).endsWith('/refresh')) {
      await new Promise<void>((resolve) => (finishRefresh = resolve));

      return Response.json(tokens);
    }

    return Response.json({ schemaVersion: 1, ownerId: tokens.ownerId, email: null });
  });
  const { handler, site } = await external();
  const status = handler({ action: 'auth.status' }, sender);
  await vi.waitFor(() => expect(finishRefresh).toBeTypeOf('function'));
  // The refresh cleared the stored credentials before its request; the link must still wait.
  const link = site({ type: 'filecab.link-request' }, website);
  finishRefresh();
  await status;
  expect(await link).toEqual({ ok: false, code: 'already-signed-in' });
});

test('install opens the connect page; an update does not', async () => {
  await worker();
  const installed = mocks.browser.runtime.onInstalled.addListener.mock.calls.at(
    -1,
  )![0] as (details: { reason: string }) => void;
  installed({ reason: 'update' });
  installed({ reason: 'install' });
  await vi.waitFor(() => expect(mocks.browser.tabs.create).toHaveBeenCalledTimes(1));
  const opened = new URL(vi.mocked(mocks.browser.tabs.create).mock.calls[0]![0].url);
  expect(opened.origin).toBe(website.origin);
  expect(opened.hash).not.toContain(
    (mocks.session['filecab.auth.link'] as { verifier: string }).verifier,
  );
});
