import { expect, test, type BrowserContext } from '@playwright/test';
import { API_HEADERS, emptyPull, preflight } from './fixtures/api';
import { choose } from './fixtures/select';
import {
  CatalogImportJobKind,
  CatalogImportJobState,
  CatalogImportPhase,
} from '../../packages/contracts/src/index';

const OWNER_ID = '0f1e2d3c-0000-4000-8000-000000000001';

const GENRES = [
  { genreId: 'genre-comedy', key: 'comedy', labels: { en: 'Comedy', ru: 'Комедия' } },
  { genreId: 'genre-drama', key: 'drama', labels: { en: 'Drama', ru: 'Драма' } },
  { genreId: 'genre-horror', key: 'horror', labels: { en: 'Horror', ru: 'Ужасы' } },
];

/** Returns an import job of a provider in the given state. */
function importJob(state: CatalogImportJobState) {
  return {
    jobId: '0f1e2d3c-0000-4000-8000-000000000002',
    provider: 'tmdb',
    kind: CatalogImportJobKind.Full,
    state,
    phase: CatalogImportPhase.Detail,
    counts: { created: 7, failed: 0 },
    entries: 3,
    pauses: 0,
    resumeAt: null,
    error: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    finishedAt: null,
  };
}

/** Serves a signed-in account and the operator routes. It records the operator requests. */
async function mockApi(context: BrowserContext, operator: boolean) {
  const api = {
    tmdbState: CatalogImportJobState.Running,
    startStatus: 202,
    genreMapStatus: 200,
    requests: [] as string[],
    mappings: [] as unknown[],
    reviews: [] as unknown[],
    genreRefreshes: [] as unknown[],
    conflicts: [
      {
        conflictId: 'conflict-1',
        provider: 'tmdb',
        externalId: '18',
        currentGenreId: null,
        proposedKey: 'drama',
        labels: { en: 'Drama', ru: 'Драма' },
        reason: 'target-missing',
        createdAt: '2026-12-01T10:00:00.000Z',
      },
    ],
  };
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    if (await preflight(route)) return;

    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1/', '');
    const method = route.request().method();
    const reply = (json: unknown, status = 200) =>
      route.fulfill({ status, headers: API_HEADERS, json });

    if (path === 'auth/me')
      return reply({ schemaVersion: 1, ownerId: OWNER_ID, email: null, operator });

    if (path === 'replication/pull') return emptyPull(route);

    if (path === 'list-sync') return reply({ schemaVersion: 1, providers: [] });

    if (path === 'catalog/genres') return reply({ schemaVersion: 1, genres: GENRES });

    if (!path.startsWith('catalog/admin/')) return reply({ code: 'NOT_FOUND' }, 404);

    api.requests.push(`${method} ${path}${url.search}`);

    if (path === 'catalog/admin/posters')
      return reply({
        schemaVersion: 1,
        store: { usedBytes: 1024, maxBytes: 4096, workerMaxBytes: 2048 },
        files: { states: { downloading: 0, stored: 1 }, origins: { worker: 1, resolve: 0 } },
        lastRunAt: null,
        nextRunAt: null,
        kinopoiskToday: null,
        kinopoiskDays: [],
        pauses: [],
      });

    if (path === 'catalog/admin/import/queue')
      return reply({
        schemaVersion: 1,
        provider: 'tmdb',
        categories: [
          {
            category: 'films',
            pending: 41,
            imported: 12,
            skipped: 0,
            missing: 0,
            newReleasePending: 5,
          },
        ],
      });

    if (path === 'catalog/admin/jobs/daily') return reply({ schemaVersion: 1, days: [] });

    if (path === 'catalog/admin/jobs')
      return reply({ schemaVersion: 1, items: [], nextCursor: null });

    if (path === 'catalog/admin/cache')
      return reply({ schemaVersion: 1, provider: null, searchPages: 9 });

    if (path === 'catalog/admin/genres/review')
      return reply({ schemaVersion: 1, mappings: api.mappings, conflicts: api.conflicts });

    if (path === 'catalog/admin/genres/refresh') {
      api.genreRefreshes.push(route.request().postDataJSON());

      return reply({ schemaVersion: 1, imported: 3, unresolved: 0, conflicts: [] });
    }

    if (path === 'catalog/admin/genres/conflicts/conflict-1/resolve') {
      api.conflicts = [];

      return reply({ schemaVersion: 1, entriesStale: true });
    }

    if (path === 'catalog/admin/genres/mappings/tmdb/35') {
      api.reviews.push(route.request().postDataJSON());

      if (api.genreMapStatus !== 200)
        return reply({ message: 'Mapping failed' }, api.genreMapStatus);

      return reply({ schemaVersion: 1, entriesStale: false });
    }

    if (method === 'POST' && path === 'catalog/admin/import' && api.startStatus !== 202)
      return reply({ message: 'Disabled', correlationId: 'request-42' }, api.startStatus);

    if (path === 'catalog/admin/import/stop') api.tmdbState = CatalogImportJobState.Cancelled;

    if (path.startsWith('catalog/admin/import')) {
      const tmdb =
        url.searchParams.get('provider') === 'tmdb' ||
        route.request().postDataJSON()?.provider === 'tmdb';

      return reply({
        schemaVersion: 1,
        job: tmdb ? importJob(api.tmdbState) : null,
        nextRunAt: null,
        upstreamMissing: { count: 0, oldestFetchedAt: null },
      });
    }

    return reply({ schemaVersion: 1, job: null });
  });

  return api;
}

test('the sidebar opens the admin panel only for an operator', async ({ page, context }) => {
  await mockApi(context, true);
  await page.goto('/library/anime');
  await page.getByRole('button', { name: 'Admin', exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('article', { name: 'TMDB import' })).toContainText('running');
});

test('an account without the operator flag gets no panel and sends no operator request', async ({
  page,
  context,
}) => {
  const api = await mockApi(context, false);
  await page.goto('/admin');
  await expect(page.getByText('Operator access is required')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Admin', exact: true })).toHaveCount(0);
  expect(api.requests).toEqual([]);
});

test('a visitor without a session sees the sign-in prompt', async ({ page, context }) => {
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    if (await preflight(route)) return;

    await route.fulfill({ status: 401, headers: API_HEADERS, json: { code: 'UNAUTHORIZED' } });
  });
  await page.goto('/admin');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
});

test('a refused operator route shows that operator access is required', async ({
  page,
  context,
}) => {
  await mockApi(context, true);
  await context.route('http://127.0.0.1:3001/api/v1/catalog/admin/**', async (route) => {
    if (await preflight(route)) return;

    await route.fulfill({ status: 403, headers: API_HEADERS, json: { message: 'Forbidden' } });
  });
  await page.goto('/admin');
  await expect(page.getByText('Operator access is required')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('an active job can only be stopped, after a confirmation', async ({ page, context }) => {
  const api = await mockApi(context, true);
  await page.goto('/admin/imports');
  const tmdb = page.getByRole('article', { name: 'TMDB import' });
  const smotret = page.getByRole('article', { name: 'Smotret import' });
  await expect(tmdb.getByRole('button', { name: 'Start' })).toBeDisabled();
  await expect(smotret.getByRole('button', { name: 'Start' })).toBeEnabled();
  await expect(smotret.getByRole('button', { name: 'Stop' })).toHaveCount(0);

  await tmdb.getByRole('button', { name: 'Stop' }).click();
  const dialog = page.getByRole('dialog', { name: 'Stop the TMDB import?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(api.requests).not.toContain('POST catalog/admin/import/stop');

  await tmdb.getByRole('button', { name: 'Stop' }).click();
  await dialog.getByRole('button', { name: 'Stop' }).click();
  await expect(tmdb.getByRole('status')).toHaveText('Done. Job state: cancelled');
  await expect(tmdb.getByRole('button', { name: 'Stop' })).toHaveCount(0);
  await expect(tmdb.getByRole('button', { name: 'Start' })).toBeEnabled();
});

test('a full import asks for confirmation and reports a turned off job', async ({
  page,
  context,
}) => {
  const api = await mockApi(context, true);
  api.startStatus = 503;
  await page.goto('/admin/imports');
  const smotret = page.getByRole('article', { name: 'Smotret import' });
  await smotret.getByRole('button', { name: 'Start' }).click();
  const dialog = page.getByRole('dialog', { name: 'Start the Smotret import?' });
  await expect(dialog).toContainText('A full import reads all series.');
  expect(api.requests).not.toContain('POST catalog/admin/import');

  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(smotret.getByRole('alert')).toContainText('This job is turned off on the server');
  await expect(smotret.getByRole('alert')).toContainText('request-42');
});

test('the status reads stop when the job finishes', async ({ page, context }) => {
  const api = await mockApi(context, true);
  const reads = () =>
    api.requests.filter((request) => request === 'GET catalog/admin/import?provider=tmdb').length;
  await page.clock.install();
  await page.goto('/admin/imports');
  const tmdb = page.getByRole('article', { name: 'TMDB import' });
  await expect(tmdb).toContainText('running');

  const queueReads = () =>
    api.requests.filter((request) => request.startsWith('GET catalog/admin/import/queue')).length;
  await expect.poll(queueReads).toBe(1);

  api.tmdbState = CatalogImportJobState.Succeeded;
  await page.clock.runFor(5000);
  await expect(tmdb).toContainText('succeeded');
  // The first read, the interval read and the final read after the job finishes.
  await expect.poll(queueReads).toBe(3);
  const queueFinished = queueReads();

  const finished = reads();
  await page.clock.runFor(20000);
  expect(reads()).toBe(finished);
  expect(queueReads()).toBe(queueFinished);
});

test('clearing the search cache asks for confirmation first', async ({ page, context }) => {
  const api = await mockApi(context, true);
  await page.goto('/admin/cache');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Clear the search cache?' });
  await expect(dialog).toContainText('all providers');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(api.requests).not.toContain('DELETE catalog/admin/cache');

  await choose(page, 'Provider', 'tmdb');
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(dialog).toContainText('tmdb');
  await dialog.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByRole('status')).toHaveText('Removed search pages: 9');
  expect(api.requests).toContain('DELETE catalog/admin/cache?provider=tmdb');
});

test('a resolved genre with stale entries offers to publish them', async ({ page, context }) => {
  await mockApi(context, true);
  await page.goto('/admin/genres');
  const publish = page.getByRole('button', { name: 'Publish catalog data to library entries' });
  await expect(page.getByRole('button', { name: 'Keep current' })).toBeDisabled();
  await expect(publish).toHaveCount(0);

  await page.getByRole('button', { name: 'Accept proposed' }).click();
  await expect(page.getByText('Nothing to review')).toBeVisible();
  await expect(publish).toBeVisible();
});

test('the genre picker starts at the current genre and maps a searched one', async ({
  page,
  context,
}) => {
  const api = await mockApi(context, true);
  api.conflicts = [];
  api.mappings = [
    {
      provider: 'tmdb',
      externalId: '35',
      genreId: 'genre-comedy',
      labels: { en: 'Comedy' },
      verified: false,
    },
  ];
  await page.goto('/admin/genres');
  const picker = page.getByRole('combobox', { name: 'Genre' });
  const map = page.getByRole('button', { name: 'Map', exact: true });
  await expect(picker).toHaveValue('Comedy');
  await expect(map).toBeDisabled();

  await picker.click();
  await expect(page.getByRole('option')).toHaveCount(3);
  await expect(page.getByRole('option', { selected: true })).toHaveText('Comedy');

  await picker.fill('zzz');
  await expect(page.getByText('No genres found')).toBeVisible();
  await picker.press('Escape');
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await expect(picker).toHaveValue('Comedy');

  await picker.fill('УЖАС');
  await expect(page.getByRole('option')).toHaveText(['Horror']);
  await picker.press('Enter');
  await expect(picker).toHaveValue('Horror');
  await expect(page.getByRole('listbox', { name: 'Genre', includeHidden: true })).toHaveCount(0);

  await expect(page.getByRole('button', { name: 'Verify', exact: true })).toHaveCount(0);
  api.genreMapStatus = 409;
  await map.click();
  const error = page.getByRole('alert').filter({ hasText: 'Mapping failed' });
  await expect(error).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(error).toHaveCount(0);
  api.genreMapStatus = 200;
  await expect(picker).toHaveValue('Comedy');
  await expect(map).toBeDisabled();
  await picker.fill('УЖАС');
  await picker.press('Enter');

  await map.click();
  await expect
    .poll(() => api.reviews)
    .toEqual([
      { action: 'map', genreKey: 'horror' },
      { action: 'map', genreKey: 'horror' },
    ]);
});

test('genre status and refresh controls act independently', async ({ page, context }) => {
  const api = await mockApi(context, true);
  api.mappings = [
    {
      provider: 'tmdb',
      externalId: '35',
      genreId: 'unlisted-genre',
      labels: { en: 'Comedy', ru: 'Комедия' },
      verified: true,
    },
    {
      provider: 'tmdb',
      externalId: '27',
      genreId: 'genre-horror',
      labels: { en: 'Horror', ru: 'Ужасы' },
      verified: false,
    },
  ];
  await page.goto('/admin/genres');
  const table = page.getByRole('table', { name: 'Genre mappings' });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Provider',
    'English',
    'Russian',
    'Mapped genre',
    'Actions',
  ]);
  const comedy = table.getByRole('row').filter({ hasText: 'Комедия' });
  const horror = table.getByRole('row').filter({ hasText: 'Ужасы' });
  await expect(comedy.getByRole('cell', { name: 'tmdb' })).toHaveAccessibleDescription(
    'External ID: 35',
  );
  await expect(comedy.getByRole('combobox', { name: 'Genre' })).toHaveValue('Comedy');
  await expect(comedy.getByRole('button', { name: 'Verified' })).toBeDisabled();
  await expect(horror.getByRole('button', { name: 'Verify' })).toBeEnabled();
  await page.getByRole('combobox', { name: 'Status', exact: true }).click();
  await page.getByRole('option', { name: 'Verified', exact: true }).click();
  await expect(horror).toHaveCount(0);
  await expect(comedy).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept proposed' })).toHaveCount(0);

  await page.getByRole('combobox', { name: 'Refresh language' }).click();
  await page.getByRole('option', { name: 'RU', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(() => api.genreRefreshes).toEqual([{ provider: 'tmdb', locale: 'ru' }]);
  const result = page.getByText(/Imported: 3/);
  await expect(result).toBeVisible();
  await page.getByRole('combobox', { name: 'Refresh language' }).click();
  await page.getByRole('option', { name: 'EN', exact: true }).click();
  await expect(result).toHaveCount(0);
  await expect(comedy).toBeVisible();
});

test('the genre filters are read from the URL and kept in it', async ({ page, context }) => {
  const api = await mockApi(context, true);
  api.conflicts = [];
  api.mappings = [
    {
      provider: 'smotret',
      externalId: '8',
      genreId: 'genre-drama',
      labels: { en: 'Drama', ru: 'Драма' },
      verified: true,
    },
    {
      provider: 'smotret',
      externalId: '14',
      genreId: 'genre-horror',
      labels: { en: 'Horror', ru: 'Ужасы' },
      verified: false,
    },
  ];
  await page.goto('/admin/genres?provider=smotret&status=unverified');
  const provider = page.getByRole('combobox', { name: 'Provider', exact: true });
  const status = page.getByRole('combobox', { name: 'Status', exact: true });
  const table = page.getByRole('table', { name: 'Genre mappings' });
  const drama = table.getByRole('row').filter({ hasText: 'Драма' });
  await expect(provider).toContainText('Smotret');
  await expect(status).toContainText('Unverified');
  await expect(table.getByRole('row').filter({ hasText: 'Ужасы' })).toBeVisible();
  await expect(drama).toHaveCount(0);
  expect(api.requests).toContain(
    'GET catalog/admin/genres/review?provider=smotret&includeVerified=true',
  );

  await status.click();
  await page.getByRole('option', { name: 'Verified', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/genres\?provider=smotret&status=verified$/);
  await expect(drama).toBeVisible();

  await status.click();
  await page.getByRole('option', { name: 'All statuses' }).click();
  await expect(page).toHaveURL(/\/admin\/genres\?provider=smotret$/);
});

test('a chart without data says so, and the table view lists the values', async ({
  page,
  context,
}) => {
  await mockApi(context, true);
  await page.goto('/admin/history');
  await expect(page.getByRole('region', { name: 'Runs by day' })).toContainText(
    'No jobs in this period',
  );

  await page.getByRole('link', { name: 'Imports' }).click();
  const queue = page.getByRole('region', { name: 'TMDB import queue' });
  await queue.getByRole('button', { name: 'Table view' }).click();
  await expect(queue.getByRole('row', { name: 'Films 41 12 0 0 5' })).toBeVisible();
});

test('the run duration chart says when older runs are left out', async ({ page, context }) => {
  await mockApi(context, true);
  await context.route('http://127.0.0.1:3001/api/v1/catalog/admin/jobs?**', async (route) => {
    if (await preflight(route)) return;

    await route.fulfill({
      headers: API_HEADERS,
      json: {
        schemaVersion: 1,
        items: [{ createdAt: new Date().toISOString(), durationSeconds: 60 }],
        nextCursor: 'older',
      },
    });
  });
  await page.goto('/admin/history');
  await expect(page.getByRole('region', { name: 'Run duration' })).toContainText(
    'Showing the latest 5 runs',
  );
});
