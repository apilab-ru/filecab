import { Theme } from '@filecab/library';
import { browser } from 'wxt/browser';
import { detectPageTheme } from './detect-page-theme';
import { readableActiveTab } from './page-reader';
import { cachedPageRules } from './page-rules-store';

/** The popup waits at most this long for the page theme, then uses the theme setting. */
export const PAGE_THEME_TIMEOUT_MS = 300;

/** Converts the detector result, which the page returns, to a theme. Page data is untrusted. */
const PAGE_THEMES: Record<string, Theme> = { dark: Theme.Dark, light: Theme.Light };

/** Reads the theme of the active tab, or returns null when the tab cannot be read. */
async function readPageTheme(): Promise<Theme | null> {
  // The popup waits for the theme, so it uses the rules that the device has, without a request.
  const rules = await cachedPageRules();
  const tab = await readableActiveTab(rules.excludedHosts);

  if (!tab) return null;

  const [injection] = await browser.scripting.executeScript({
    target: { tabId: tab.id },
    func: detectPageTheme,
  });

  return PAGE_THEMES[String(injection?.result)] ?? null;
}

/**
 * Returns the theme of the active page for the popup, or null after a failure or the timeout.
 * See the Popup theme section of specs/library-ui.md.
 */
export function activePageTheme(): Promise<Theme | null> {
  return Promise.race([
    readPageTheme().catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), PAGE_THEME_TIMEOUT_MS)),
  ]);
}
