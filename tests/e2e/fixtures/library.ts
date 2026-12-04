import type { Page } from '@playwright/test';

/** Activates an action on the first visible library card. */
export async function cardAction(page: Page, name: string) {
  await page
    .locator('.library-card:visible')
    .first()
    .getByRole('button', { name, exact: true })
    .click();
}

/**
 * Creates a manual anime entry through the device repository of the extension. The full page has
 * no Add button, so tests seed entries this way.
 */
export async function addLocalEntry(page: Page, userTitle: string) {
  // A string keeps Vitest from rewriting `import()`, so Playwright and Vitest tests can use it.
  await page.evaluate(`
    import(location.origin + '/storage-test.js').then(async (module) => {
      const repository = await module.LocalLibraryRepository.open();

      try {
        await repository.create(module.Category.Anime, { userTitle: ${JSON.stringify(userTitle)} });
      } finally {
        await repository.close();
      }
    })
  `);
}
