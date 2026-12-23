import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  Category,
  Granularity,
  emptySnapshot,
  type CatalogRecord,
} from '../../packages/contracts/src/index';
import { skipWelcome } from './fixtures/popup';

const extensionPath = resolve('apps/extension/output/chrome-mv3-dev');
const catalog: CatalogRecord = {
  schemaVersion: 1,
  catalogId: 'ab13b77a-a016-4fe7-a0d8-25c1119af301',
  category: Category.Films,
  granularity: Granularity.Film,
  snapshot: {
    ...emptySnapshot(),
    titles: { en: 'Catalog title' },
    descriptions: { en: 'A catalog description.' },
  },
};

/** Starts the production extension with a disposable profile and no provider or account secrets. */
async function launch(profile: string): Promise<{ context: BrowserContext; origin: string }> {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await skipWelcome(worker);
  await context.route('http://127.0.0.1:3001/api/v1/catalog/**', async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname.endsWith('/capabilities'))
      return route.fulfill({
        json: {
          schemaVersion: 1,
          defaults: { films: 'fixture', tv: 'fixture', anime: 'fixture' },
          providers: [
            {
              provider: 'fixture',
              categories: ['films'],
              operations: ['search'],
              filters: [],
              ordering: [],
              languages: ['en', 'ru'],
              referenceSources: [],
              browse: true,
            },
          ],
        },
      });

    return route.fulfill({
      json: { schemaVersion: 1, locale: 'en', page: 1, results: [catalog], hasMore: false },
    });
  });

  return { context, origin: `chrome-extension://${new URL(worker.url()).host}` };
}

/** Stubs the active-tab grant and runs the selection reader on selected document text. */
async function stubPageSelection(page: Page, text: string): Promise<void> {
  await page.addInitScript((selectedText) => {
    const scope = globalThis as unknown as Record<string, Record<string, object> | undefined>;

    for (const api of [scope.chrome, scope.browser]) {
      if (!api) continue;

      Object.defineProperty(api.tabs, 'query', {
        value: async () => [{ id: 7, url: 'https://example.com/title' }],
      });
      Object.defineProperty(api, 'scripting', {
        configurable: true,
        value: {
          executeScript: async (options: {
            func: (...args: unknown[]) => unknown;
            args?: unknown[];
          }) => {
            if (!options.args) return [{ result: 'light' }];

            if (options.args.length !== 1) throw new Error('Page extraction unavailable');

            const text = document.createTextNode(selectedText);
            document.body.append(text);
            const range = document.createRange();
            range.selectNodeContents(text);
            const selection = window.getSelection()!;
            selection.removeAllRanges();
            selection.addRange(range);
            try {
              return [{ result: options.func(...options.args) }];
            } finally {
              selection.removeAllRanges();
              text.remove();
            }
          },
        },
      });
    }
  }, text);
}

test('opening the popup searches the selected page text, and a blank selection opens Page', async () => {
  test.setTimeout(60000);
  const profile = await mkdtemp(join(tmpdir(), 'filecab-popup-selection-'));
  const { context, origin } = await launch(profile);
  try {
    await context.route('http://127.0.0.1:3001/api/v1/catalog/capabilities', (route) =>
      route.fulfill({
        json: {
          schemaVersion: 1,
          defaults: { anime: 'fixture' },
          providers: [
            {
              provider: 'fixture',
              categories: ['anime'],
              operations: ['search'],
              filters: [],
              ordering: [],
              languages: ['en', 'ru'],
              referenceSources: [],
              browse: false,
            },
          ],
        },
      }),
    );
    const popup = await context.newPage();
    await stubPageSelection(popup, '  A & B\n  東京  ');
    const search = popup.waitForRequest((request) => {
      const url = new URL(request.url());

      return (
        url.pathname === '/api/v1/catalog/search' && url.searchParams.get('query') === 'A & B 東京'
      );
    });
    await popup.goto(`${origin}/popup.html`);
    await expect(popup.getByRole('button', { name: 'Search', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(popup.getByRole('searchbox', { name: 'Title' })).toHaveValue('A & B 東京');
    await search;
    await popup.close();

    const blank = await context.newPage();
    await stubPageSelection(blank, '  \n  ');
    await blank.goto(`${origin}/popup.html`);
    await expect(blank.getByRole('button', { name: 'Page', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('popup search shows skeleton cards while the search runs', async () => {
  test.setTimeout(60000);
  const profile = await mkdtemp(join(tmpdir(), 'filecab-popup-skeleton-'));
  const { context, origin } = await launch(profile);
  try {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    // Routes added later run first, so this route holds the searches before the fixture route.
    await context.route(
      (url) => url.pathname === '/api/v1/catalog/search',
      async (route) => {
        await held;
        await route.fallback();
      },
    );
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 380, height: 600 });
    await popup.goto(`${origin}/popup.html#/search/films`);
    const loading = popup.getByRole('status', { name: 'Searching…' });
    await expect(loading).toBeVisible();
    await expect(popup.getByText('Searching…')).toHaveCount(0);
    await popup.screenshot({ path: test.info().outputPath('popup-search-skeleton.png') });
    release();
    await expect(popup.getByRole('list', { name: 'Search results' })).toBeVisible();
    await expect(loading).toHaveCount(0);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('popup search shows card details, opens the editor only after a click, saves after Save and edits the saved card directly', async () => {
  test.setTimeout(60000);
  const profile = await mkdtemp(join(tmpdir(), 'filecab-popup-search-'));
  const { context, origin } = await launch(profile);
  try {
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 380, height: 600 });
    await popup.goto(`${origin}/popup.html#/search/films`);
    await expect(popup.getByRole('button', { name: 'Films', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(popup.getByRole('list', { name: 'Search results' })).toBeVisible();
    await expect(popup.getByRole('dialog')).toHaveCount(0);
    await popup.getByRole('searchbox', { name: 'Title' }).fill('Catalog');
    const card = popup.getByRole('list', { name: 'Search results' }).getByRole('listitem');
    const result = card.getByRole('button', { name: 'Catalog title' });
    await expect(result).toBeVisible();
    // Details replace the card body and close with Escape.
    const toggle = card.getByRole('button', { name: 'Details', exact: true });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(card.locator('.title-details')).toContainText('A catalog description.');
    await expect(result).toBeHidden();
    await popup.screenshot({ path: test.info().outputPath('popup-card-details.png') });
    await popup.keyboard.press('Escape');
    await expect(card.locator('.title-details')).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(result).toBeVisible();
    // A single result does not open the editor by itself.
    await popup.waitForTimeout(500);
    await expect(popup.getByRole('dialog')).toHaveCount(0);
    await result.click();
    const editor = popup.getByRole('dialog', { name: 'Add title' });
    await expect(editor.locator('.catalog-title')).toHaveText('Catalog title');
    await expect(
      editor.getByRole('group', { name: 'Status' }).getByRole('button', { pressed: true }),
    ).toHaveText('Planned');
    await editor.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(popup.getByRole('dialog')).toHaveCount(0);
    expect(
      await popup.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await card.getByRole('button', { name: 'Add title', exact: true }).click();
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(popup.getByRole('dialog')).toHaveCount(0);
    // A saved card changes status and progress directly, without the editor.
    const status = card.getByRole('combobox', { name: 'Status' });
    const progress = card.getByRole('textbox', { name: 'Progress' });
    await expect(status).toContainText('Planned');
    await expect(progress).toHaveValue('0');
    await expect(card).toContainText('/ ?');
    await card.getByRole('button', { name: 'Add one episode' }).click();
    await expect(progress).toHaveValue('1');
    await progress.fill('5');
    await progress.press('Enter');
    await expect(progress).toHaveValue('5');
    await status.click();
    await popup.getByRole('option', { name: 'Watching' }).click();
    await expect(status).toContainText('Watching');
    await expect(popup.getByRole('dialog')).toHaveCount(0);
    await result.click();
    const saved = popup.getByRole('dialog', { name: 'Edit' });
    await expect(
      saved.getByRole('group', { name: 'Status' }).getByRole('button', { pressed: true }),
    ).toHaveText('Watching');
    await expect(saved.getByLabel('Progress', { exact: true })).toHaveValue('5');
    await popup.getByRole('button', { name: 'Cancel', exact: true }).click();
    await popup.getByRole('button', { name: 'Anime', exact: true }).click();
    await expect(popup).toHaveURL(/#\/search\/anime\?q=Catalog$/);
    await expect(popup.getByRole('status').filter({ hasText: 'unavailable' })).toBeVisible();
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('full-page catalog Add/Edit share durable entries and preserve offline edits after restart', async () => {
  test.setTimeout(60000);
  const profile = await mkdtemp(join(tmpdir(), 'filecab-catalog-'));
  let { context, origin } = await launch(profile);
  try {
    const full = await context.newPage();
    const popup = await context.newPage();
    const errors: string[] = [];
    full.on('pageerror', (error) => errors.push(error.message));
    popup.on('pageerror', (error) => errors.push(error.message));
    await full.goto(`${origin}/full-page.html#/catalog/films`);
    await popup.goto(`${origin}/full-page.html#/catalog/films`);
    await expect(full.locator('.library-card__title:visible')).toHaveText('Catalog title');
    await full.getByRole('button', { name: 'Add title', exact: true }).click();
    await expect(full.locator('.catalog-page .fc-rating-picker__trigger')).toHaveText('Unrated');
    await expect(full.getByRole('dialog')).toHaveCount(0);
    await full
      .locator('.catalog-page')
      .getByRole('button', { name: 'Rating', exact: true })
      .click();
    await full
      .getByRole('dialog', { name: 'Your rating', exact: true })
      .getByRole('button', { name: '8', exact: true })
      .click();
    await expect(full.locator('.catalog-page .fc-rating-picker__trigger')).toHaveText('8 / 10');
    await expect(popup.locator('.catalog-page .fc-rating-picker__trigger')).toHaveText('8 / 10');
    await full
      .locator('.library-card:visible')
      .getByRole('button', { name: 'Edit', exact: true })
      .click();
    await full.getByRole('button', { name: 'Add comment', exact: true }).click();
    await full.getByLabel('Comment', { exact: true }).fill('First saved note');
    await full.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(full.getByRole('dialog')).toHaveCount(0);
    await popup
      .locator('.library-card:visible')
      .getByRole('button', { name: 'Edit', exact: true })
      .click();
    await expect(popup.getByLabel('Comment', { exact: true })).toHaveValue('First saved note');
    await full
      .locator('.library-card:visible')
      .getByRole('button', { name: 'Edit', exact: true })
      .click();
    await full.getByLabel('Comment', { exact: true }).fill('Concurrent committed note');
    await full.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(full.getByRole('dialog')).toHaveCount(0);
    await context.setOffline(true);
    await popup.getByLabel('Comment', { exact: true }).fill('Offline note');
    await popup.getByRole('dialog').getByLabel('Progress', { exact: true }).fill('24');
    await popup.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(popup.getByRole('alert')).toContainText('changed in another window');
    await expect(popup.getByLabel('Comment', { exact: true })).toHaveValue('Offline note');
    await popup.getByRole('button', { name: 'Use current versions and keep my draft' }).click();
    await popup.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(popup.getByRole('dialog')).toHaveCount(0);
    expect(errors).toEqual([]);
    await context.close();
    ({ context, origin } = await launch(profile));
    const reopened = await context.newPage();
    await reopened.goto(`${origin}/full-page.html#/catalog/films`);
    await expect(reopened.locator('.catalog-page .fc-rating-picker__trigger')).toHaveText('8 / 10');
    await reopened
      .locator('.library-card:visible')
      .getByRole('button', { name: 'Edit', exact: true })
      .click();
    await expect(reopened.getByLabel('Comment', { exact: true })).toHaveValue('Offline note');
    // A film card has no progress control. The editor keeps the offline progress.
    await expect(reopened.getByRole('dialog').getByLabel('Progress', { exact: true })).toHaveValue(
      '24',
    );
    const rows = await reopened.evaluate(async () => {
      const module = await import(/* @vite-ignore */ `${location.origin}/storage-test.js`);
      const repository = await module.LocalLibraryRepository.open();
      const snapshot = await repository.snapshot();
      await repository.close();

      return snapshot.rows.filter((row: { entry: { deleted: boolean } }) => !row.entry.deleted);
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].entry.progress).toBe(24);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('a confirmed interrupted local merge recovers after browser restart and keeps the latest link', async () => {
  test.setTimeout(60000);
  const profile = await mkdtemp(join(tmpdir(), 'filecab-merge-'));
  let { context, origin } = await launch(profile);
  try {
    const full = await context.newPage();
    await full.goto(`${origin}/full-page.html#/catalog/films`);
    await expect(full.locator('.library-card__title:visible')).toHaveText('Catalog title');
    const before = await full.evaluate(async (record) => {
      const module = await import(/* @vite-ignore */ `${location.origin}/storage-test.js`);
      const repository = await module.LocalLibraryRepository.open();
      const manual = await repository.create(module.Category.Films, {
        userTitle: 'Catalog title',
        comment: 'Private manual note',
        progress: 12,
        sourceUrls: ['https://watch.test/manual'],
      });
      const donor = await repository.create(
        module.Category.Films,
        { userTitle: 'Donor title', sourceUrls: ['https://watch.test/donor'] },
        record,
      );
      const preview = await repository.previewCatalog(
        manual.entryId,
        manual.localRevision,
        record,
        donor.entryId,
        donor.localRevision,
        {},
      );
      const upsert = repository.database.entries.incrementalUpsert.bind(
        repository.database.entries,
      );
      let writes = 0;
      repository.database.entries.incrementalUpsert = async (...args: unknown[]) => {
        if (++writes === 2) throw new Error('Simulated interruption after donor commit');

        return upsert(...args);
      };
      try {
        await repository.applyCatalog(preview.before, preview.proposed);
      } catch {
        /* The committed journal must retain the survivor proposal. */
      }
      repository.database.entries.incrementalUpsert = upsert;
      await repository.close();

      return { entryId: manual.entryId, createdAt: manual.entry.createdAt };
    }, catalog);
    await context.close();
    ({ context, origin } = await launch(profile));
    const reopened = await context.newPage();
    await reopened.goto(`${origin}/full-page.html#/catalog/films`);
    await expect(reopened.locator('.library-card:visible .library-card__title')).toHaveText(
      'Catalog title',
    );
    const result = await reopened.evaluate(async () => {
      const module = await import(/* @vite-ignore */ `${location.origin}/storage-test.js`);
      const repository = await module.LocalLibraryRepository.open();
      const snapshot = await repository.snapshot();
      const journals = await module.readCollection(repository.database.merges);
      await repository.close();

      return {
        active: snapshot.rows.filter((row: { entry: { deleted: boolean } }) => !row.entry.deleted),
        journals,
      };
    });
    expect(result.journals).toEqual([]);
    expect(result.active).toHaveLength(1);
    expect(result.active[0].entry).toMatchObject({
      entryId: before.entryId,
      createdAt: before.createdAt,
      catalogId: catalog.catalogId,
      comment: 'Private manual note',
      progress: 12,
      // The donor was modified last, so the merge keeps its link.
      sources: [expect.objectContaining({ originalUrl: 'https://watch.test/donor' })],
    });
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
