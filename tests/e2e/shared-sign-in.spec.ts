import {
  chromium,
  expect,
  test,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test';
import { resolve } from 'node:path';
import { API_HEADERS, emptyPull, preflight } from './fixtures/api';
import { skipWelcome } from './fixtures/popup';

const WEBSITE = 'http://127.0.0.1:5173';

const API = 'http://127.0.0.1:3001/api/v1';

const CODE = 'c'.repeat(43);

interface Account {
  ownerId: string;
  email: string;
}

const ALICE: Account = {
  ownerId: '10000000-0000-4000-8000-00000000000a',
  email: 'alice@example.com',
};

const BOB: Account = {
  ownerId: '10000000-0000-4000-8000-00000000000b',
  email: 'bob@example.com',
};

/** The requests of both surfaces that start or finish a shared sign-in. */
const SHARING_PATHS = [
  'auth/extension/link',
  'auth/exchange',
  'auth/website/link',
  'auth/website/exchange',
];

/** The globals that the worker fixture adds. */
interface WorkerFixture {
  apiCalls: string[];
  googleWindows: number;
}

/** The parts of the extension API that the fixtures use in the worker. */
interface WorkerApi {
  identity: { launchWebAuthFlow(): Promise<string> };
  storage: {
    local: {
      set(value: unknown): Promise<void>;
      get(key: string): Promise<Record<string, unknown>>;
    };
    session: { set(value: unknown): Promise<void> };
  };
}

/** Replaces only the external I/O of the worker: the API and the Google window. */
async function mockWorker(worker: Worker, account: Account): Promise<void> {
  await worker.evaluate(
    ({ account, code }) => {
      const fixture = globalThis as unknown as WorkerFixture & { chrome: WorkerApi };
      fixture.apiCalls = [];
      fixture.googleWindows = 0;
      fixture.chrome.identity.launchWebAuthFlow = async () => {
        fixture.googleWindows++;

        throw new Error('A Google window must not open');
      };
      globalThis.fetch = async (input) => {
        const path = new URL(String(input)).pathname.replace('/api/v1/', '');
        fixture.apiCalls.push(path);
        const reply = (body: object) => new Response(JSON.stringify({ schemaVersion: 1, ...body }));

        if (path === 'auth/exchange')
          return reply({
            ownerId: account.ownerId,
            accessToken: 'fixture-access',
            refreshToken: 'fixture-refresh',
            accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
            sessionExpiresAt: new Date(Date.now() + 2592000000).toISOString(),
          });

        if (path === 'auth/website/link') return reply({ code });

        if (path === 'auth/me') return reply(account);

        if (path === 'library') return reply({ revision: '0', entries: [] });

        if (path === 'replication/pull')
          return reply({
            documents: [],
            checkpoint: { cursor: '0', entryId: null },
            hasMore: false,
          });

        if (path === 'replication/push') return reply({ conflicts: [] });

        if (path === 'account/username') return reply({ username: null });

        if (path === 'list-sync') return reply({ providers: [] });

        return reply({});
      };
    },
    { account, code: CODE },
  );
}

/** Gives the extension a stored session, as after an earlier sign-in. */
async function seedExtensionSession(worker: Worker, account: Account): Promise<void> {
  await worker.evaluate(async ({ ownerId }) => {
    const { chrome } = globalThis as unknown as { chrome: WorkerApi };
    await chrome.storage.session.set({
      'filecab.auth.access': {
        ownerId,
        accessToken: 'fixture-access',
        accessExpiresAt: new Date(Date.now() + 900000).toISOString(),
      },
    });
    await chrome.storage.local.set({
      'filecab.auth.refresh': { ownerId, refreshToken: 'fixture-refresh' },
    });
  }, account);
}

/**
 * Mocks the API of the website with a cookie session that the test controls. Requests wait for
 * `ready`, so that the page cannot overtake the worker fixture.
 */
async function mockWebsiteApi(
  context: BrowserContext,
  signedIn: Account | null,
  exchangeAccount: Account,
  ready: Promise<unknown> = Promise.resolve(),
) {
  const session = { account: signedIn, calls: [] as string[] };
  await context.route(`${API}/**`, async (route) => {
    if (await preflight(route)) return;

    await ready;
    const path = new URL(route.request().url()).pathname.replace('/api/v1/', '');
    session.calls.push(path);
    const reply = (body: object) =>
      route.fulfill({ headers: API_HEADERS, json: { schemaVersion: 1, ...body } });

    if (path === 'auth/me' || path === 'auth/refresh')
      return session.account
        ? reply(session.account)
        : route.fulfill({ status: 401, headers: API_HEADERS, json: { code: 'UNAUTHORIZED' } });

    if (path === 'auth/extension/link') return reply({ code: CODE });

    if (path === 'auth/website/exchange') {
      session.account = exchangeAccount;

      return reply(exchangeAccount);
    }

    if (path === 'auth/logout') {
      session.account = null;

      return route.fulfill({ status: 204, headers: API_HEADERS });
    }

    if (path === 'library') return reply({ revision: '0', entries: [] });

    if (path === 'replication/pull') return emptyPull(route);

    if (path === 'replication/push') return reply({ conflicts: [] });

    if (path === 'account/username') return reply({ username: null });

    if (path === 'list-sync') return reply({ providers: [] });

    return reply({});
  });

  return session;
}

/** Launches Chromium with a fresh profile, so that the extension is newly installed. */
async function launch() {
  const extensionPath = resolve('apps/extension/output/chrome-mv3-dev');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    baseURL: WEBSITE,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  const google: string[] = [];
  context.on('request', (request) => {
    if (/accounts\.google\.com|auth\/google\//.test(request.url())) google.push(request.url());
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const origin = `chrome-extension://${new URL(worker.url()).host}`;

  return { context, worker, origin, google };
}

/** Waits for the tab that the worker opens after the install. */
async function installTab(context: BrowserContext): Promise<Page> {
  const find = () => context.pages().find((page) => page.url().includes('/connect-extension'));
  await expect.poll(() => !!find()).toBe(true);

  return find()!;
}

/** Returns the API paths that the worker requested. */
function workerCalls(worker: Worker): Promise<string[]> {
  return worker.evaluate(() => (globalThis as unknown as WorkerFixture).apiCalls);
}

/** Checks that neither the worker nor any page started a Google sign-in. */
async function expectNoGoogleWindow(worker: Worker, google: string[]): Promise<void> {
  expect(await worker.evaluate(() => (globalThis as unknown as WorkerFixture).googleWindows)).toBe(
    0,
  );
  expect(google).toEqual([]);
}

/** Opens the popup and its account menu, and checks the signed-in email. */
async function expectPopupAccount(context: BrowserContext, origin: string, account: Account) {
  const popup = await context.newPage();
  await popup.goto(`${origin}/popup.html`);
  await popup.getByRole('button', { name: 'Account', exact: true }).click();
  await expect(popup.getByText(account.email, { exact: true })).toBeVisible();
  await expect(popup.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Sign in', exact: true })).toHaveCount(0);
  await popup.close();
}

test('a website session signs in a newly installed extension from the connect page', async () => {
  const { context, worker, origin, google } = await launch();
  try {
    let release!: () => void;
    const ready = new Promise<void>((resolve) => {
      release = resolve;
    });
    const website = await mockWebsiteApi(context, ALICE, ALICE, ready);
    await mockWorker(worker, ALICE);
    release();
    const page = await installTab(context);

    // No click: the page links by itself.
    await expect(page.getByText('Extension connected', { exact: true })).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
    expect(website.calls).toContain('auth/extension/link');
    expect(await workerCalls(worker)).toContain('auth/exchange');
    expect(website.calls).not.toContain('auth/website/exchange');
    await expectPopupAccount(context, origin, ALICE);
    await expectNoGoogleWindow(worker, google);
  } finally {
    await context.close();
  }
});

test('an extension session signs in the website when a page loads', async () => {
  const { context, worker, origin, google } = await launch();
  try {
    await (await installTab(context)).close();
    await mockWorker(worker, ALICE);
    await seedExtensionSession(worker, ALICE);
    await skipWelcome(worker);
    const website = await mockWebsiteApi(context, null, ALICE);
    const page = await context.newPage();
    await page.goto('/');

    await expect(page.getByRole('link', { name: ALICE.email })).toBeVisible();
    expect(await workerCalls(worker)).toContain('auth/website/link');
    expect(website.calls).toContain('auth/website/exchange');
    expect(website.calls).not.toContain('auth/extension/link');
    await expectPopupAccount(context, origin, ALICE);
    await expectNoGoogleWindow(worker, google);
  } finally {
    await context.close();
  }
});

test('two different accounts stay as they are', async () => {
  const { context, worker, origin, google } = await launch();
  try {
    await (await installTab(context)).close();
    await mockWorker(worker, BOB);
    await seedExtensionSession(worker, BOB);
    await skipWelcome(worker);
    const website = await mockWebsiteApi(context, ALICE, BOB);
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByRole('link', { name: ALICE.email })).toBeVisible();

    // The ping stores the website hint; the sharing lock is free when the sharing has ended.
    await expect
      .poll(() =>
        worker.evaluate(async () => {
          const { chrome } = globalThis as unknown as { chrome: WorkerApi };
          const key = 'filecab.auth.websiteHint';

          return !!(await chrome.storage.local.get(key))[key];
        }),
      )
      .toBe(true);
    await page.evaluate(() => navigator.locks.request('filecab-shared-sign-in', () => {}));

    await expectPopupAccount(context, origin, BOB);
    await expect(page.getByRole('link', { name: ALICE.email })).toBeVisible();
    const calls = [...website.calls, ...(await workerCalls(worker))];
    expect(calls.filter((path) => SHARING_PATHS.includes(path))).toEqual([]);
    await expectNoGoogleWindow(worker, google);
  } finally {
    await context.close();
  }
});

test('a manual sign-out on the website is not undone until the user asks', async () => {
  const { context, worker, origin, google } = await launch();
  try {
    await (await installTab(context)).close();
    await mockWorker(worker, ALICE);
    await seedExtensionSession(worker, ALICE);
    await skipWelcome(worker);
    const website = await mockWebsiteApi(context, ALICE, ALICE);
    const page = await context.newPage();
    await page.goto('/settings');
    const signOut = page.getByRole('button', { name: 'Sign out', exact: true });
    const offer = page.getByRole('button', { name: 'Sign in with the extension account' });
    await signOut.click();
    await expect(offer).toBeVisible();

    await page.reload();
    await expect(offer).toBeVisible();
    await page.evaluate(() => navigator.locks.request('filecab-shared-sign-in', () => {}));
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
    await expect(signOut).toHaveCount(0);
    expect(website.calls).not.toContain('auth/website/exchange');
    expect(await workerCalls(worker)).not.toContain('auth/website/link');
    await expectPopupAccount(context, origin, ALICE);

    await offer.click();
    await expect(signOut).toBeVisible();
    await expect(offer).toHaveCount(0);
    expect(website.calls).toContain('auth/website/exchange');
    expect(await workerCalls(worker)).toContain('auth/website/link');
    await expectNoGoogleWindow(worker, google);
  } finally {
    await context.close();
  }
});
