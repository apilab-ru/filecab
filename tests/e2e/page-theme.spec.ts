import { expect, test, type Page } from '@playwright/test';
import { detectPageTheme } from '../../apps/extension/src/page/detect-page-theme';

/** Shows the given page markup and returns the theme that the popup would use for it. */
async function themeOf(page: Page, html: string) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.setContent(html);

  return page.evaluate(detectPageTheme);
}

test('the popup theme follows the page background at the edges of the viewport', async ({
  page,
}) => {
  expect(await themeOf(page, '<body style="background: #fff">Text</body>')).toBe('light');
  expect(await themeOf(page, '<body style="background: #15171c">Text</body>')).toBe('dark');
  // Any CSS color syntax works, also when only a full-height wrapper has the background.
  expect(
    await themeOf(
      page,
      '<body style="margin: 0; background: #fff"><main style="min-height: 100vh; background: oklch(0.2 0.02 260)">Text</main></body>',
    ),
  ).toBe('dark');
  // A dark video player in the middle of a light page does not change the theme.
  expect(
    await themeOf(
      page,
      '<body style="background: #fafafa"><div style="width: 60vw; height: 80vh; margin: 5vh auto; background: #000"></div></body>',
    ),
  ).toBe('light');
  // Without a background, the page color scheme decides.
  expect(await themeOf(page, '<html style="color-scheme: dark"><body>Text</body></html>')).toBe(
    'dark',
  );
  expect(
    await themeOf(page, '<html style="color-scheme: light dark"><body>Text</body></html>'),
  ).toBe('light');
});
