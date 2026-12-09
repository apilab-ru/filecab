import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  Category,
  Granularity,
  emptySnapshot,
  type CatalogRecord,
  type PageExtraction,
} from '../../packages/contracts/src/index';

const extensionPath = resolve('apps/extension/output/chrome-mv3-dev');
const pageUrl = 'https://www.kinopoisk.ru/film/301/';
const record: CatalogRecord = {
  schemaVersion: 1,
  catalogId: 'ab13b77a-a016-4fe7-a0d8-25c1119af399',
  category: Category.Films,
  granularity: Granularity.Film,
  snapshot: {
    ...emptySnapshot(),
    titles: { en: 'The Matrix' },
    references: [{ source: 'kinopoisk', id: '301' }],
  },
};
const extraction: PageExtraction = {
  url: pageUrl,
  title: 'Матрица',
  category: Category.Films,
  references: [{ source: 'kinopoisk', id: '301' }],
  ruleId: 'kinopoisk',
  searchOnly: false,
};

/** Starts the production extension with fixture catalog answers and no provider secrets. */
async function launch(profile: string): Promise<{ context: BrowserContext; origin: string }> {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  await context.route('http://127.0.0.1:3001/api/v1/**', async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname.endsWith('/catalog/capabilities'))
      return route.fulfill({
        json: {
          schemaVersion: 1,
          defaults: { films: 'fixture', tv: 'fixture', anime: 'fixture' },
          providers: [
            {
              provider: 'fixture',
              categories: ['films'],
              operations: ['search', 'resolve-reference'],
              filters: [],
              ordering: [],
              languages: ['en', 'ru'],
              referenceSources: ['kinopoisk'],
            },
          ],
        },
      });

    if (url.pathname.endsWith('/catalog/providers/kinopoisk/301'))
      return route.fulfill({ json: record });

    if (url.pathname.endsWith('/catalog/search'))
      return route.fulfill({
        json: { schemaVersion: 1, locale: 'en', page: 1, results: [], hasMore: false },
      });

    // Page rules and every other route are offline, so the bundled rules apply.
    return route.abort('failed');
  });

  return { context, origin: `chrome-extension://${new URL(worker.url()).host}` };
}

/**
 * Opens the popup with a stubbed active tab. A test cannot grant `activeTab`, so the stub
 * replaces only the two browser calls. The page rule fixtures test the engine itself. The theme
 * read has no arguments, so the stub answers it with the given page theme.
 */
async function popup(
  context: BrowserContext,
  origin: string,
  tabUrl: string,
  result: PageExtraction | null,
  theme?: 'dark' | 'light',
): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width: 380, height: 600 });
  await page.addInitScript(
    ({ url, value, pageTheme }) => {
      const scope = globalThis as unknown as Record<string, Record<string, object> | undefined>;

      // Chrome exposes the same APIs as `chrome` and `browser`. WXT uses either one.
      for (const api of [scope.chrome, scope.browser]) {
        if (!api) continue;

        Object.defineProperty(api.tabs, 'query', { value: async () => [{ id: 7, url }] });
        Object.defineProperty(api, 'scripting', {
          configurable: true,
          value: {
            executeScript: async (options: { args?: unknown[] }) => {
              if (!options.args) return [{ result: pageTheme }];

              if (!value) throw new Error('Cannot access contents of the page');

              return [{ result: value }];
            },
          },
        });
      }
    },
    { url: tabUrl, value: result, pageTheme: theme },
  );
  await page.goto(`${origin}/popup.html#/page/anime`);

  return page;
}

/** Reads the active device entries through the production storage bundle. */
async function entries(page: Page) {
  return page.evaluate(async () => {
    const module = await import(/* @vite-ignore */ `${location.origin}/storage-test.js`);
    const repository = await module.LocalLibraryRepository.open();
    const snapshot = await repository.snapshot();
    await repository.close();

    return snapshot.rows
      .filter((row: { entry: { deleted: boolean } }) => !row.entry.deleted)
      .map(
        (row: {
          entry: {
            catalogId: string | null;
            userTitle: string;
            snapshot: { titles: Record<string, string> };
            sources: { originalUrl: string }[];
          };
        }) => ({
          // A linked entry shows the catalog title. Its user title stays empty.
          title: row.entry.catalogId ? row.entry.snapshot.titles.en : row.entry.userTitle,
          link: row.entry.sources[0]?.originalUrl ?? null,
        }),
      );
  });
}

test('the Page tab shows the referenced record, opens it on a click, saves the page link, moves it on a card click and shares the title with Search', async () => {
  test.setTimeout(60000);
  const profile = await mkdtemp(join(tmpdir(), 'filecab-page-'));
  const { context, origin } = await launch(profile);
  try {
    const first = await popup(context, origin, pageUrl, extraction);
    // The referenced record does not open by itself. A click on its card opens the editor.
    const referenced = first
      .getByRole('list', { name: 'Search results' })
      .getByRole('listitem')
      .filter({ hasText: 'The Matrix' })
      .first();
    await expect(referenced).toBeVisible();
    await first.waitForTimeout(500);
    await expect(first.getByRole('dialog')).toHaveCount(0);
    await referenced.getByRole('button', { name: 'The Matrix' }).click();
    const editor = first.getByRole('dialog', { name: 'Add title' });
    await expect(editor.locator('.workspace-editor__catalog-title')).toHaveText('The Matrix');
    await expect(
      editor.getByRole('group', { name: 'Status' }).getByRole('button', { pressed: true }),
    ).toHaveText('Planned');
    await expect(editor.getByText('Viewing link')).toHaveCount(0);
    await expect(editor.getByText(pageUrl)).toHaveCount(0);
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(first.getByRole('dialog')).toHaveCount(0);
    expect(await entries(first)).toEqual([{ title: 'The Matrix', link: pageUrl }]);
    await first.close();

    // A saved entry does not open by itself. A click on its linked card opens the editor.
    const second = await popup(context, origin, pageUrl, extraction);
    const linkedCard = second
      .getByRole('list', { name: 'Search results' })
      .getByRole('listitem')
      .filter({ hasText: 'The Matrix' });
    await expect(
      linkedCard.getByRole('img', { name: 'This page is linked to this entry' }),
    ).toBeVisible();
    await expect(second.getByRole('dialog')).toHaveCount(0);

    // A Chrome popup is only as tall as its content. The status menu must stay inside it.
    await second.setViewportSize({ width: 380, height: 330 });
    const status = linkedCard.getByRole('combobox', { name: 'Status' });
    await status.click();
    await expect(second.getByRole('option')).toHaveCount(5);
    await second.getByRole('option', { name: 'Watching' }).click();
    await expect(status).toContainText('Watching');
    await second.setViewportSize({ width: 380, height: 600 });
    await linkedCard.getByRole('button', { name: 'The Matrix' }).click();
    await expect(second.getByRole('dialog', { name: 'Edit' })).toBeVisible();
    await second.getByRole('button', { name: 'Cancel', exact: true }).click();

    // Saving the page to another entry moves the link and names the entry that loses it.
    await second.getByRole('button', { name: 'Add manual entry', exact: true }).click();
    const manual = second.getByRole('dialog', { name: 'Add title' });
    await expect(manual.getByLabel('Title', { exact: true })).toHaveValue('Матрица');
    await expect(manual.getByRole('status')).toHaveText(
      'Save moves the page link from “The Matrix” to this entry.',
    );
    await manual.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(second.getByRole('dialog')).toHaveCount(0);
    expect(await entries(second)).toEqual(
      expect.arrayContaining([
        { title: 'The Matrix', link: null },
        { title: 'Матрица', link: pageUrl },
      ]),
    );
    await second.close();

    // The reference names "The Matrix", but "Матрица" holds the link. A click on the
    // "The Matrix" card moves the link to it and ends the conflict.
    const third = await popup(context, origin, pageUrl, extraction);
    await expect(third.getByRole('alert')).toContainText('Choose the entry to edit.');
    const cards = third.getByRole('list', { name: 'Search results' }).getByRole('listitem');
    const matrix = cards.filter({ hasText: 'The Matrix' });
    await expect(
      matrix.getByRole('img', { name: 'This page is linked to this entry' }),
    ).toHaveCount(0);
    await matrix.getByRole('button', { name: 'The Matrix' }).click();
    await expect(
      matrix.getByRole('img', { name: 'This page is linked to this entry' }),
    ).toBeVisible();
    await expect(third.getByRole('dialog')).toHaveCount(0);
    await expect(third.getByText('Choose the entry to edit.', { exact: false })).toHaveCount(0);
    await expect(third.getByText('No catalog titles found.')).toHaveCount(0);
    expect(await entries(third)).toEqual(
      expect.arrayContaining([
        { title: 'The Matrix', link: pageUrl },
        { title: 'Матрица', link: null },
      ]),
    );

    // Page and Search share the title text and the category.
    await third.getByRole('textbox', { name: 'Title' }).fill('Matrix Reloaded');
    await third.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(third).toHaveURL(/#\/search\/films\?q=Matrix\+Reloaded$/);
    await expect(third.getByRole('searchbox', { name: 'Title' })).toHaveValue('Matrix Reloaded');
    await third.getByRole('searchbox', { name: 'Title' }).fill('Matrix Revolutions');
    await third.getByRole('button', { name: 'Page', exact: true }).click();
    await expect(third.getByRole('dialog')).toHaveCount(0);
    await expect(third.getByRole('textbox', { name: 'Title' })).toHaveValue('Matrix Revolutions');
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('a restricted tab offers retry and manual entry after a category choice', async () => {
  test.setTimeout(60000);
  const profile = await mkdtemp(join(tmpdir(), 'filecab-page-restricted-'));
  const { context, origin } = await launch(profile);
  try {
    const page = await popup(context, origin, 'chrome://extensions/', null);
    await expect(page.getByRole('alert')).toContainText('This page cannot be read.');
    await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
    const add = page.getByRole('button', { name: 'Add manual entry', exact: true });
    await expect(add).toBeDisabled();
    await page.getByRole('textbox', { name: 'Title' }).fill('Мой фильм');
    await expect(add).toBeDisabled();
    await page.getByRole('button', { name: 'TV series', exact: true }).click();
    await add.click();
    const editor = page.getByRole('dialog', { name: 'Add title' });
    await expect(editor.getByLabel('Title', { exact: true })).toHaveValue('Мой фильм');
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await entries(page)).toEqual([{ title: 'Мой фильм', link: null }]);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});

test('the popup uses the theme of the active page and the full page uses the theme setting', async () => {
  test.setTimeout(60000);
  const profile = await mkdtemp(join(tmpdir(), 'filecab-page-theme-'));
  const { context, origin } = await launch(profile);
  try {
    const dark = await popup(context, origin, pageUrl, extraction, 'dark');
    await expect(dark.locator('html')).toHaveAttribute('data-theme', 'dark');
    // The popup Settings have no theme choice.
    await dark.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(
      dark
        .getByRole('button', { name: 'Sign out', exact: true })
        .or(dark.getByRole('heading', { name: 'Account', exact: true })),
    ).toBeVisible();
    await expect(dark.getByRole('group', { name: 'Appearance', exact: true })).toHaveCount(0);
    const light = await popup(context, origin, pageUrl, extraction, 'light');
    await expect(light.locator('html')).toHaveAttribute('data-theme', 'light');
    // The full page keeps the theme setting. Its Dark choice does not change the popup.
    const full = await context.newPage();
    await full.goto(`${origin}/full-page.html#/settings`);
    await full
      .getByRole('group', { name: 'Appearance', exact: true })
      .getByRole('button', { name: 'Dark', exact: true })
      .click();
    await expect(full.locator('html')).toHaveAttribute('data-theme', 'dark');
    const page = await popup(context, origin, pageUrl, extraction, 'light');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    // A tab that cannot be read uses the theme setting.
    const restricted = await popup(context, origin, 'chrome://extensions/', null);
    await expect(restricted.locator('html')).toHaveAttribute('data-theme', 'dark');
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
});
