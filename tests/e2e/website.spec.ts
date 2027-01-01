import { expect, test } from '@playwright/test';
import { choose } from './fixtures/select';
import { publicLibraryResponse } from './fixtures/public-library';
import { API_HEADERS, emptyPull, preflight } from './fixtures/api';
import { Category, Status, emptySnapshot } from '../../packages/contracts/src/index';

test('website bootstraps without extension APIs or console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/library/anime');
  await expect(page).toHaveTitle('Filecab');
  await expect(page.getByRole('button', { name: 'Library', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(errors).toEqual([]);
});

test('signing out clears account state across website tabs', async ({ page, context }) => {
  let signedIn = true;
  await context.route('http://127.0.0.1:3001/api/v1/auth/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const headers = {
      'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'X-Filecab-Request,Content-Type',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    };

    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });

    if (path.endsWith('/logout')) {
      signedIn = false;

      return route.fulfill({ status: 204, headers });
    }

    return route.fulfill({
      status: signedIn ? 200 : 401,
      headers,
      json: signedIn
        ? { schemaVersion: 1, ownerId: '0f1e2d3c-0000-4000-8000-000000000001' }
        : { code: 'UNAUTHORIZED' },
    });
  });
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  const second = await context.newPage();
  await second.goto('/settings');
  await expect(second.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(second.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
});

test('deleting all data needs a confirmation, keeps data after a failure and signs out', async ({
  page,
  context,
}) => {
  let signedIn = true;
  let deleteStatus = 503;
  const headers = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'X-Filecab-Request,X-Filecab-Owner,Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
  };
  await context.route('http://127.0.0.1:3001/api/v1/account', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });

    if (deleteStatus === 204) signedIn = false;

    return route.fulfill({ status: deleteStatus, headers });
  });
  await context.route('http://127.0.0.1:3001/api/v1/auth/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });

    return route.fulfill({
      status: signedIn ? 200 : 401,
      headers,
      json: signedIn
        ? { schemaVersion: 1, ownerId: '0f1e2d3c-0000-4000-8000-000000000001' }
        : { code: 'UNAUTHORIZED' },
    });
  });
  await page.goto('/settings');
  const remove = page.getByRole('button', { name: 'Delete all data', exact: true });
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  await expect(remove).toBeEnabled();
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Delete all your data?' });
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible();
  await remove.click();
  await dialog.getByRole('button', { name: 'Delete all data', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Your data could not be deleted. Nothing changed. Please try again.',
  );
  deleteStatus = 204;
  await dialog.getByRole('button', { name: 'Delete all data', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Your account and all your data are deleted.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await expect(remove).toBeDisabled();
});

test('language/theme preferences propagate across tabs, persist, and retain URL filters', async ({
  page,
  context,
}) => {
  await page.goto('/library/anime?query=keep-me');
  await page.reload();
  expect(new URL(page.url()).searchParams.get('query')).toBe('keep-me');
  const second = await context.newPage();
  await second.goto('/settings');
  await choose(page, 'Language', 'Русский');
  await expect(page.getByRole('button', { name: 'Библиотека', exact: true })).toBeVisible();
  await expect(second.getByRole('heading', { name: 'Оформление', exact: true })).toBeVisible();
  await expect(second.locator('html')).toHaveAttribute('lang', 'ru');
  await page.getByRole('button', { name: 'Настройки', exact: true }).click();
  await page
    .getByRole('group', { name: 'Оформление' })
    .getByRole('button', { name: 'Тёмное', exact: true })
    .click();
  await expect(second.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(second.getByRole('button', { name: 'Тёмное', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.reload();
  await expect(page.getByRole('button', { name: 'Тёмное', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await page.setViewportSize({ width: 400, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto('/unknown/route');
  await expect(page).toHaveURL(/\/library\/anime$/);
  expect(new URL(page.url()).hash).toBe('');
});

test('first visit chooses a supported browser locale', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'ru-RU' });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.getByRole('combobox', { name: 'Язык', exact: true })).toContainText(
      'Русский',
    );
  } finally {
    await context.close();
  }
});

test('mockup library renders actual snapshot cards, filters, pagination and poster failure fallback', async ({
  page,
  context,
}) => {
  const entries = Array.from({ length: 15 }, (_, index) => ({
    schemaVersion: 1,
    entryId: `0f1e2d3c-0000-4000-8000-${String(index).padStart(12, '0')}`,
    catalogId: null,
    category: Category.Anime,
    userTitle: `Saved title ${index + 1}`,
    status: index === 14 ? Status.Hide : Status.Process,
    progress: index,
    rating: index % 11,
    comment: index === 13 ? 'find this private note' : '',
    sources: [],
    snapshot: {
      ...emptySnapshot(),
      year: 2024,
      episodeCount: 24,
      posterUrl: index === 0 ? 'https://posters.test/missing.png' : null,
    },
    // Later entries were added later. Earlier entries were changed later.
    createdAt: `2026-10-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
    updatedAt: `2026-11-${String(20 - index).padStart(2, '0')}T00:00:00.000Z`,
    serverVersion: '1',
    deleted: false,
  }));
  await context.route('https://posters.test/**', (route) => route.fulfill({ status: 404 }));
  let pulls = 0;
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    if (await preflight(route)) return;

    const headers = API_HEADERS;

    if (route.request().url().endsWith('/replication/pull')) {
      pulls++;

      return emptyPull(route);
    }

    if (route.request().url().endsWith('/list-sync'))
      return route.fulfill({ headers, json: { schemaVersion: 1, providers: [] } });

    const data = route.request().url().endsWith('/library')
      ? { schemaVersion: 1, revision: '1', entries }
      : { schemaVersion: 1, ownerId: '0f1e2d3c-0000-4000-8000-000000000002' };
    await route.fulfill({ headers, json: data });
  });
  // The default page size fills the result region: two rows of three cards in a 1192 × 554 window.
  await page.setViewportSize({ width: 1192, height: 554 });
  await page.goto('/library/anime');
  await expect(page.locator('.library-browser__pagination')).toContainText('1–6 of 14');
  // The category tab counts the titles that the default filters show. Entry 15 is hidden.
  await expect(
    page
      .getByRole('navigation', { name: 'Media categories' })
      .getByRole('button', { name: 'Anime 14' }),
  ).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.library-card')).toHaveCount(6);
  await page.getByRole('combobox', { name: 'Per page', exact: true }).click();
  await expect(page.getByRole('option')).toHaveText([/^6/, /^9/, /^12/]);
  await page.getByRole('option', { name: '9', exact: true }).click();
  await expect(page.locator('.library-card')).toHaveCount(9);
  await expect(page).toHaveURL(/[?&]size=9(&|$)/);
  // A larger window has larger options. Nine is now the default: the third row nearly fits.
  await page.setViewportSize({ width: 1280, height: 732 });
  await page.goto('/library/anime');
  await expect(page.locator('.library-browser__pagination')).toContainText('1–9 of 14');
  await expect(page.locator('.library-card')).toHaveCount(9);
  await expect(page.locator('.library-card__placeholder')).toHaveCount(9);
  // LIB-05: the default order is the added date, newest first. Entry 15 is hidden.
  await expect(page.getByRole('combobox', { name: 'Sort by', exact: true })).toContainText(
    'Date added',
  );
  await expect(page.locator('.library-card__title').first()).toHaveText('Saved title 14');
  await choose(page, 'Sort by', 'Recently updated');
  await expect(page.locator('.library-card__title').first()).toHaveText('Saved title 1');
  await choose(page, 'Sort by', 'Date added');
  await expect(page.locator('.library-card__title').first()).toHaveText('Saved title 14');
  await page.screenshot({ path: 'test-results/mockup-library-light.png', fullPage: true });
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page.locator('.library-card')).toHaveCount(5);
  await page.getByRole('searchbox', { name: 'Search your library' }).fill('private note');
  await expect(page.locator('.library-card')).toHaveCount(1);
  await expect(page.locator('.library-card__title')).toHaveText('Saved title 14');
  await page.getByRole('button', { name: 'List view', exact: true }).click();
  await expect(page.locator('.title-results')).toHaveClass(/title-results--list/);
  await page.getByRole('searchbox', { name: 'Search your library' }).fill('');
  // LIB-04: the filter panel shows hidden entries only when Hidden is selected.
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const filters = page.getByRole('dialog', { name: 'Filters & sort' });
  await filters
    .getByRole('group', { name: 'Status' })
    .getByRole('button', { name: 'Hidden' })
    .click();
  await filters.getByRole('button', { name: 'Show 1 title', exact: true }).click();
  await expect(page.locator('.library-card__title')).toHaveText('Saved title 15');
  await expect(page.locator('.filters-button__badge')).toHaveText('1');
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await filters.getByRole('button', { name: 'Reset', exact: true }).click();
  await filters.getByRole('button', { name: 'Show 14 titles', exact: true }).click();
  await expect(page.locator('.filters-button__badge')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Library menu', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await choose(page, 'Lowest rating', '6');
  await filters.getByRole('button', { name: 'Unrated', exact: true }).click();
  await expect(filters.getByRole('combobox', { name: 'Lowest rating' })).toBeDisabled();
  await filters.getByRole('button', { name: 'Show 2 titles', exact: true }).click();
  await expect(page.locator('.library-card__title')).toHaveText([
    'Saved title 12',
    'Saved title 1',
  ]);
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.reload();
  await expect(page.locator('.library-card__title')).toHaveText([
    'Saved title 12',
    'Saved title 1',
  ]);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await expect(filters.getByRole('button', { name: 'Unrated', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await filters.getByRole('button', { name: 'Reset', exact: true }).click();
  await filters.getByRole('button', { name: 'Show 14 titles', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.getByRole('button', { name: 'Grid view', exact: true }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sync now', exact: true })).toBeEnabled();
  // The library is local. Sync now pulls the server changes instead of the complete library.
  const previousPulls = pulls;
  await page.getByRole('button', { name: 'Sync now', exact: true }).click();
  await expect.poll(() => pulls).toBeGreaterThan(previousPulls);
  await expect(page.getByText('Last successful sync:', { exact: false })).toBeVisible();
  await page.screenshot({ path: 'test-results/settings-website-light.png', fullPage: true });

  await page
    .getByRole('group', { name: 'Appearance' })
    .getByRole('button', { name: 'Dark', exact: true })
    .click();
  await page.screenshot({ path: 'test-results/settings-website-dark.png', fullPage: true });
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.screenshot({ path: 'test-results/mockup-library-dark.png', fullPage: true });
});

test('website snapshot errors remain distinct from an empty library and can be retried', async ({
  page,
  context,
}) => {
  let available = false;
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    if (await preflight(route)) return;

    if (route.request().url().endsWith('/replication/pull')) return emptyPull(route);

    const headers = API_HEADERS;

    if (route.request().url().endsWith('/library')) {
      await route.fulfill({
        status: available ? 200 : 503,
        headers,
        json: { schemaVersion: 1, revision: '0', entries: [] },
      });

      return;
    }

    await route.fulfill({
      headers,
      json: { schemaVersion: 1, ownerId: '0f1e2d3c-0000-4000-8000-000000000003' },
    });
  });
  await page.goto('/library/anime');
  await expect(page.getByRole('alert')).toContainText('Can’t load data');
  await expect(page.getByText('Your library is empty.', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('searchbox', { name: 'Search your library' })).toBeDisabled();
  available = true;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.locator('.library-browser__pagination')).toContainText('0 of 0');
  await expect(page.getByText('Your library is empty.', { exact: false })).toBeVisible();
});

test('the website library shows skeleton cards while it loads, without a loading text', async ({
  page,
  context,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    if (await preflight(route)) return;

    if (route.request().url().endsWith('/replication/pull')) return emptyPull(route);

    const headers = API_HEADERS;

    if (route.request().url().endsWith('/library')) {
      await held;
      await route.fulfill({ headers, json: { schemaVersion: 1, revision: '0', entries: [] } });

      return;
    }

    await route.fulfill({
      headers,
      json: { schemaVersion: 1, ownerId: '0f1e2d3c-0000-4000-8000-000000000004' },
    });
  });
  await page.goto('/library/anime');
  const loading = page.getByRole('status', { name: 'Loading your library…' });
  await expect(loading.locator('.catalog-skeleton').first()).toBeVisible();
  await expect(page.getByText('Loading your library…', { exact: false })).toHaveCount(0);
  await expect(page.getByText('Your library is empty.', { exact: false })).toHaveCount(0);
  await expect(page.locator('.library-browser__pagination')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(loading.locator('.mobile-results .catalog-skeleton').first()).toBeVisible();
  // The mobile layout shows skeleton cards also for a list view URL.
  await page.goto('/library/anime?view=list');
  await expect(loading.locator('.mobile-results .catalog-skeleton').first()).toBeVisible();
  await expect(page.getByText('Title', { exact: true })).toHaveCount(0);

  release();
  await expect(loading).toHaveCount(0);
  await expect(page.getByText('Your library is empty.', { exact: false })).toBeVisible();
});

test('a signed-out visitor uses a guest library on the device and Settings asks to sign in to sync', async ({
  page,
  context,
}) => {
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    await route.fulfill({ status: 401, headers: API_HEADERS, json: { code: 'UNAUTHORIZED' } });
  });
  await page.goto('/library/anime');
  await expect(page.getByText('Your library is empty.', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You’re not signed in' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Sign in to sync your library.')).toBeVisible();
});

test('a public library page is read-only, counts titles, copies its link; Settings saves the username', async ({
  page,
  context,
}) => {
  const headers = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'X-Filecab-Request,X-Filecab-Owner,Content-Type',
    'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS',
  };
  const publicEntry = (title: string, category: Category) => ({
    category,
    userTitle: title,
    status: Status.Process,
    rating: 8,
    progress: 2,
    snapshot: { ...emptySnapshot(), episodeCount: 12 },
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-02T00:00:00.000Z',
  });
  let username: string | null = null;
  let signedIn = false;
  let usernameReads = 0;
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;

    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });

    const shared = publicLibraryResponse(new URL(request.url()), 'anna', [
      publicEntry('Public anime', Category.Anime),
      publicEntry('Public film', Category.Films),
    ]);

    if (shared) return route.fulfill({ headers, json: shared });

    if (path.startsWith('/api/v1/public/libraries/'))
      return route.fulfill({ status: 404, headers, json: { code: 'NOT_FOUND' } });

    if (path === '/api/v1/list-sync')
      return route.fulfill({ headers, json: { schemaVersion: 1, providers: [] } });

    if (path === '/api/v1/account/username' && request.method() === 'PUT') {
      const next = (request.postDataJSON() as { username: string }).username;

      if (next === 'taken')
        return route.fulfill({ status: 409, headers, json: { code: 'CONFLICT' } });

      username = next || null;
    }

    if (path === '/api/v1/account/username') {
      if (request.method() === 'GET') usernameReads++;

      return route.fulfill({ headers, json: { schemaVersion: 1, username } });
    }

    if (path === '/api/v1/library')
      return route.fulfill({ status: 503, headers, json: { code: 'SERVICE_UNAVAILABLE' } });

    return route.fulfill({
      status: signedIn ? 200 : 401,
      headers,
      json: signedIn
        ? { schemaVersion: 1, ownerId: '0f1e2d3c-0000-4000-8000-000000000005' }
        : { code: 'UNAUTHORIZED' },
    });
  });

  await page.goto('/u/anna');
  const header = page.getByRole('navigation', { name: 'Categories' });
  const heading = header.getByRole('heading', { name: 'anna’s library', level: 1 });
  await expect(heading).toBeVisible();
  await expect(page.getByText('Public anime')).toBeVisible();
  await expect(page.getByText('Public film')).toHaveCount(0);
  // Users is the current screen. Library and Catalog open the visitor's own screens.
  const sidebar = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(sidebar.getByRole('button', { name: 'Users', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(sidebar.getByRole('button', { name: 'Library', exact: true })).not.toHaveAttribute(
    'aria-current',
  );
  await expect(sidebar.getByRole('button', { name: 'Catalog', exact: true })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Anime 1', exact: true })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Films 1', exact: true })).toBeVisible();
  await expect(header.getByRole('button', { name: 'TV 0', exact: true })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search anna’s library' })).toBeVisible();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await header.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByText('The link is copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'http://127.0.0.1:5173/u/anna',
  );
  const card = page.locator('.library-card');
  await expect(card.getByRole('combobox')).toHaveCount(0);
  await expect(card.getByRole('spinbutton')).toHaveCount(0);
  await expect(card.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await expect(page.locator('.library-card__progress-text')).toHaveText('Progress: 2 / 12');
  // A read-only card shows the description in its body and has no Details button.
  await expect(card.locator('.library-card__description')).toHaveText('No description.');
  await expect(card.getByRole('button', { name: 'Details' })).toHaveCount(0);
  await header.getByRole('button', { name: 'Films 1', exact: true }).click();
  await expect(page).toHaveURL(/\/u\/anna\/films$/);
  await expect(heading).toBeVisible();
  await expect(page.getByText('Public film')).toBeVisible();

  // The mobile layout shows the title in its header, above the category control.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.full-page-mobile-header')).toBeVisible();
  await expect(
    page.locator('.full-page-mobile-header').getByRole('heading', { name: 'anna’s library' }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });

  // Back opens the public libraries page. Library opens the visitor's own library.
  await header.getByRole('button', { name: 'Public libraries' }).click();
  await expect(page).toHaveURL(/\/public-libs$/);
  await page.goto('/u/anna/films');
  await sidebar.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page).toHaveURL(/\/library\/films$/);
  await sidebar.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);

  await page.goto('/u/nobody');
  await expect(
    page.getByText('This public library does not exist or is not public.'),
  ).toBeVisible();

  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'Public library' })).toHaveCount(0);
  expect(usernameReads).toBe(0);

  signedIn = true;
  await page.reload();
  const field = page.getByRole('textbox', { name: 'Username' });
  await field.fill('taken');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    page.getByText('Another account uses this username.', { exact: false }),
  ).toBeVisible();
  await expect(field).toHaveValue('taken');
  await field.fill('anna');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('link', { name: 'http://127.0.0.1:5173/u/anna' })).toBeVisible();
  await field.fill('');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Public access is off.')).toBeVisible();
});

test('a public library searches, filters and paginates on the server', async ({
  page,
  context,
}) => {
  const headers = {
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'X-Filecab-Request,Content-Type',
  };
  const shared = Array.from({ length: 25 }, (_, index) => ({
    category: Category.Anime,
    userTitle: `Shared title ${index + 1}`,
    status: index % 5 === 0 ? Status.Process : Status.Planned,
    rating: 0,
    progress: 0,
    snapshot: { ...emptySnapshot(), genres: index % 2 ? [] : ['action'] },
    createdAt: `2026-10-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
    updatedAt: '2026-11-01T00:00:00.000Z',
  }));
  const requests: URL[] = [];
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    const url = new URL(route.request().url());

    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });

    const json = publicLibraryResponse(url, 'anna', shared);

    if (!json) return route.fulfill({ status: 401, headers, json: { code: 'UNAUTHORIZED' } });

    requests.push(url);

    return route.fulfill({ headers, json });
  });
  const pages = () => requests.filter((url) => url.pathname.endsWith('/entries'));
  const counts = () => requests.filter((url) => url.pathname.endsWith('/count'));
  const titles = page.locator('.library-card__title');

  // A genre that the category does not have leaves the URL after the first page returns.
  await page.goto('/u/anna?genre=unknown&view=list');
  await expect(titles.first()).toHaveText('Shared title 25');
  await expect(page).not.toHaveURL(/genre=/);
  const first = pages()[0]!.searchParams;
  expect(first.get('category')).toBe('anime');
  expect(first.get('locale')).toBe('en');
  expect(first.get('page')).toBe('1');
  expect(Number(first.get('size'))).toBeGreaterThan(0);
  // The first request already has the measured page size, so no request with a guessed size starts.
  expect(new Set(pages().map((url) => url.searchParams.get('size')))).toEqual(
    new Set([first.get('size')]),
  );
  expect(first.has('view')).toBe(false);

  // The server searches. The browser shows its page.
  const search = page.getByRole('searchbox', { name: 'Search anna’s library' });
  await search.pressSequentially('title 1');
  await expect(page).toHaveURL(/q=title\+1/);
  await expect(titles.first()).toHaveText('Shared title 19');
  expect(
    pages()
      .map((url) => url.searchParams.get('q'))
      .filter(Boolean),
  ).toEqual(['title 1']);
  await page.getByRole('searchbox', { name: 'Search anna’s library' }).fill('');

  // The filter panel asks the server for the count of its draft.
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Filters & sort' });
  await sheet
    .getByRole('group', { name: 'Status' })
    .getByRole('button', { name: 'Watching' })
    .click();
  await sheet.getByRole('button', { name: 'Show 5 titles', exact: true }).click();
  expect(counts().at(-1)!.searchParams.getAll('status')).toEqual(['process']);
  await expect(page).toHaveURL(/status=process/);
  await expect(titles).toHaveText([
    'Shared title 21',
    'Shared title 16',
    'Shared title 11',
    'Shared title 6',
    'Shared title 1',
  ]);

  // The next page is a new server request.
  await page.goto('/u/anna');
  await expect(titles.first()).toHaveText('Shared title 25');
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect.poll(() => pages().at(-1)!.searchParams.get('page')).toBe('2');

  // The mobile list requests the next page at its end and shows the pages together.
  await page.setViewportSize({ width: 390, height: 844 });
  requests.length = 0;
  await page.goto('/u/anna?page=500');
  const items = page.locator('.mobile-entry');
  await expect(items).toHaveCount(20);
  // Strict Mode can cancel and restart the initial request.
  expect(new Set(pages().map((url) => url.searchParams.get('page')))).toEqual(new Set(['1']));
  requests.length = 0;
  await page.getByRole('status', { name: 'Loading more titles…' }).scrollIntoViewIfNeeded();
  await expect(items).toHaveCount(25);
  await expect(items.last()).toContainText('Shared title 1');
  expect(pages().map((url) => url.searchParams.get('page'))).toEqual(['2']);
});

/** Builds one library of the public libraries list. */
function publicSummary(username: string, watching: string | null = null) {
  return {
    username,
    updatedAt: new Date().toISOString(),
    counts: { anime: 12, films: 3, tv: 0 },
    posters: [],
    watching: watching && { userTitle: watching, titles: {} },
  };
}

test('the public libraries page searches, sorts, loads more and opens a library', async ({
  page,
  context,
}) => {
  const requests: URL[] = [];
  let failing = true;
  let nextPageFails = true;
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const headers = {
      'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'X-Filecab-Request,Content-Type',
    };

    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });

    const shared = publicLibraryResponse(url, 'anna', []);

    if (shared) return route.fulfill({ headers, json: shared });

    if (url.pathname !== '/api/v1/public/libraries')
      return route.fulfill({ status: 401, headers, json: { code: 'UNAUTHORIZED' } });

    requests.push(url);
    const query = url.searchParams.get('query') ?? '';
    const secondPage = url.searchParams.get('page') === '2';

    if (failing || (secondPage && nextPageFails))
      return route.fulfill({ status: 503, headers, json: { code: 'SERVICE_UNAVAILABLE' } });

    // The first library moves to the second page between the requests.
    const libraries = [
      publicSummary('anna', 'Frieren'),
      publicSummary(secondPage ? 'mira' : 'kenji'),
    ];

    return route.fulfill({
      headers,
      json: {
        schemaVersion: 1,
        libraries: libraries.filter(({ username }) => username.includes(query)),
        page: secondPage ? 2 : 1,
        hasMore: !secondPage && !query,
      },
    });
  });

  await page.goto('/public-libs');
  await expect(page.getByRole('heading', { name: 'Public libraries', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Can’t load data' })).toBeVisible({
    timeout: 15_000,
  });
  failing = false;
  await page.getByRole('button', { name: 'Refresh' }).click();
  const region = page.getByRole('region', { name: 'Public libraries' });
  const cards = region.getByRole('listitem');
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('Updated today');
  await expect(cards.first()).toContainText('Now watching: Frieren');
  await expect(cards.nth(1)).not.toContainText('Now watching');
  await expect(navigation.getByRole('button', { name: 'Users', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('navigation', { name: 'Categories' })).toHaveCount(0);

  // A failed next page keeps the cards and the button.
  const more = page.getByRole('button', { name: 'Show more' });
  await more.click();
  await expect(page.getByText('More libraries could not be loaded. Try again.')).toBeVisible({
    timeout: 15_000,
  });
  await expect(cards).toHaveCount(2);
  nextPageFails = false;
  await more.click();
  await expect(cards).toHaveCount(3);
  await expect(more).toHaveCount(0);

  await choose(page, 'Sort:', 'Most titles');
  await expect(page).toHaveURL(/\/public-libs\?sort=titles$/);
  await expect.poll(() => requests.at(-1)?.searchParams.get('sort')).toBe('titles');

  const search = page.getByRole('searchbox', { name: 'Search by username' });
  await search.fill('nobody');
  await expect(page.getByText('No usernames match your search.')).toBeVisible();
  await search.fill('anna');
  await expect(cards).toHaveCount(1);
  await expect(page).toHaveURL(/q=anna/);

  // The username search does not become a title search of the visitor's library.
  await navigation.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page).toHaveURL(/\/library\/anime$/);
  await page.goBack();
  await region.getByRole('link', { name: 'anna' }).click();
  await expect(page).toHaveURL(/\/u\/anna$/);
  await page.getByRole('button', { name: 'Public libraries' }).click();
  await page.getByRole('button', { name: 'Share my library' }).click();
  await expect(page).toHaveURL(/\/settings#public-library$/);
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeInViewport();
});

for (const viewport of [
  { width: 1280, height: 500 },
  { width: 390, height: 600 },
])
  test(`Share my library shows the username field of Settings at ${viewport.width} px`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize(viewport);
    await context.route('http://127.0.0.1:3001/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      const headers = {
        'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
        'Access-Control-Allow-Credentials': 'true',
        'Access-Control-Allow-Headers': 'X-Filecab-Request,Content-Type',
      };

      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });

      if (path === '/api/v1/public/libraries')
        return route.fulfill({
          headers,
          json: { schemaVersion: 1, libraries: [], page: 1, hasMore: false },
        });

      if (path === '/api/v1/account/username')
        return route.fulfill({ headers, json: { schemaVersion: 1, username: null } });

      if (path.startsWith('/api/v1/auth/'))
        return route.fulfill({
          headers,
          json: { schemaVersion: 1, ownerId: '0f1e2d3c-0000-4000-8000-000000000006' },
        });

      return route.fulfill({ status: 503, headers, json: { code: 'SERVICE_UNAVAILABLE' } });
    });

    await page.goto('/public-libs');
    await page.getByRole('button', { name: 'Share my library' }).click();
    const username = page.getByRole('textbox', { name: 'Username' });
    await expect(username).toBeInViewport();

    // A direct visit waits for the account before it scrolls.
    await page.reload();
    await expect(username).toBeInViewport();
  });
