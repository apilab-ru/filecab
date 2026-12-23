import { browser } from 'wxt/browser';
import { readableActiveTab } from './page-reader';
import { cachedPageRules } from './page-rules-store';

const SELECTION_TIMEOUT_MS = 300;

/** Reads the selected text in the main document of the active tab, if it is readable. */
async function readPageSelection(): Promise<string> {
  const rules = await cachedPageRules();
  const tab = await readableActiveTab(rules.excludedHosts);

  if (!tab) return '';

  const [injection] = await browser.scripting.executeScript({
    target: { tabId: tab.id },
    func: (limit: number) =>
      (window.getSelection()?.toString() ?? '').replace(/\s+/g, ' ').trim().slice(0, limit),
    args: [200],
  });

  return typeof injection?.result === 'string' ? injection.result : '';
}

/** Returns the selected title, or an empty string after a failed or slow read. */
export function activePageSelection(): Promise<string> {
  return Promise.race([
    readPageSelection().catch(() => ''),
    new Promise<string>((resolve) => setTimeout(() => resolve(''), SELECTION_TIMEOUT_MS)),
  ]);
}
