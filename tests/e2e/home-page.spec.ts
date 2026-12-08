import { expect, test } from '@playwright/test';

const STORE_URL = 'https://chromewebstore.google.com/detail/poiackckjbminlmppejhfkmjkfpfegkd';

const HEADERS = {
  'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
  'Access-Control-Allow-Credentials': 'true',
};

test('the home page links to the store, the web library and Settings', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page).toHaveTitle('Filecab');
  await expect(
    page.getByRole('heading', { name: 'Your watchlist, right where you watch.', level: 1 }),
  ).toBeVisible();

  for (const link of await page.getByRole('link', { name: 'Add to Chrome' }).all())
    await expect(link).toHaveAttribute('href', STORE_URL);

  await page.getByRole('link', { name: 'Features', exact: true }).click();
  await expect(page).toHaveURL(/#features$/);
  await expect(
    page.getByRole('heading', { name: 'Everything for your watchlist', level: 2 }),
  ).toBeInViewport();

  await page.getByRole('link', { name: 'Open web library' }).first().click();
  await expect(page).toHaveURL(/\/library\/anime$/);
  await expect(page.getByRole('button', { name: 'Library', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );

  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Site links' })
    .getByRole('link', { name: 'Settings' })
    .click();
  await expect(page).toHaveURL(/\/settings$/);
  expect(errors).toEqual([]);
});

test('an address with a section anchor opens the home page at that section', async ({ page }) => {
  await page.goto('/#share');
  await expect(
    page.getByRole('heading', { name: 'Share your library', level: 2 }),
  ).toBeInViewport();
  await expect(page.getByRole('heading', { level: 1 })).not.toBeInViewport();

  await page.goto('/#features');
  await expect(
    page.getByRole('heading', { name: 'Everything for your watchlist', level: 2 }),
  ).toBeInViewport();
});

test('the home page shows sample public libraries without links or requests', async ({
  page,
  context,
}) => {
  const publicRequests: string[] = [];
  await context.route('http://127.0.0.1:3001/api/v1/**', (route) => {
    publicRequests.push(route.request().url());

    return route.fulfill({ status: 401, headers: HEADERS, json: { code: 'UNAUTHORIZED' } });
  });
  await page.goto('/');
  const samples = page.getByRole('list', { name: 'Example public libraries' });
  await expect(samples.getByRole('listitem')).toHaveText([
    /vik.*265 titles/,
    /mira.*148 titles/,
    /kenji.*93 titles/,
  ]);
  await expect(samples.getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Browse public libraries' })).toHaveAttribute(
    'href',
    '/public-libs',
  );
  expect(publicRequests.filter((url) => url.includes('/public/'))).toEqual([]);
});

test('the popup preview shows the real popup with sample data, takes no clicks and sends no catalog requests', async ({
  page,
  context,
}) => {
  const catalogRequests: string[] = [];
  await context.route('http://127.0.0.1:3001/api/v1/**', (route) => {
    catalogRequests.push(route.request().url());

    return route.fulfill({ status: 401, headers: HEADERS, json: { code: 'UNAUTHORIZED' } });
  });
  await page.goto('/');
  const preview = page.getByRole('figure', { name: 'Filecab popup preview' });
  await expect(preview.locator('.popup-card')).toHaveCount(1);
  await expect(
    preview.getByText('Frieren: Beyond Journey’s End', { exact: true }).last(),
  ).toBeVisible();
  await expect(preview.locator('.page-capture__input')).toHaveValue(
    'Frieren: Beyond Journey’s End',
  );
  // The popup is inert: it takes no clicks and the website stays on the home page.
  await expect(preview.locator('[inert]')).toHaveCount(1);
  await preview.getByText('Search', { exact: true }).click({ force: true });
  await expect(page).toHaveURL(/\/$/);
  await expect(preview.locator('.popup-card')).toHaveCount(1);
  expect(catalogRequests.filter((url) => url.includes('/catalog'))).toEqual([]);
});

test('the home page language control changes the interface language', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Language', exact: true }).click();
  await page.getByRole('option', { name: 'Русский' }).click();
  await expect(
    page.getByRole('heading', { name: 'Ваш список просмотра — там, где вы смотрите.' }),
  ).toBeVisible();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the menu shows the links and the install link can be copied', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Add to Chrome' })).toHaveCount(0);
    await expect(page.getByText('The extension runs in Chrome on a computer.')).toBeVisible();

    const menu = page.getByRole('button', { name: 'Menu' });
    const navigation = page
      .getByRole('banner')
      .getByRole('navigation', { name: 'Main navigation' });
    await expect(navigation).toBeHidden();
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await expect(navigation.getByRole('link', { name: 'Features' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(navigation).toBeHidden();
    await menu.click();
    await navigation.getByRole('link', { name: 'Public libraries' }).click();
    await expect(page).toHaveURL(/#share$/);
    await expect(navigation).toBeHidden();

    await page.getByRole('button', { name: 'Copy link to install on computer' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'The link is copied.' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(STORE_URL);
  });
});
