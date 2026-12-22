import { browser } from 'wxt/browser';
import type { InterfacePreferences, PreferenceStorage } from '@filecab/library';

const STORAGE_KEY = 'filecab-interface';

/** Keeps only the known preference fields of a stored record. */
function preferencesOf(stored: unknown): InterfacePreferences {
  const value = stored as InterfacePreferences | undefined;

  return {
    locale: value?.locale,
    theme: value?.theme,
    welcomeShown: value?.welcomeShown,
    stripDismissal: value?.stripDismissal,
  };
}

export const extensionPreferences: PreferenceStorage = {
  read: async () => {
    const data = await browser.storage.local.get(STORAGE_KEY);

    return preferencesOf(data[STORAGE_KEY]);
  },
  write: async (patch) => {
    await navigator.locks.request(`${STORAGE_KEY}:write`, async () => {
      const data = await browser.storage.local.get(STORAGE_KEY);
      await browser.storage.local.set({
        [STORAGE_KEY]: { ...preferencesOf(data[STORAGE_KEY]), ...patch },
      });
    });
  },
  subscribe: (changed) => {
    const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && changes[STORAGE_KEY])
        changed(preferencesOf(changes[STORAGE_KEY].newValue));
    };
    browser.storage.onChanged.addListener(listener);

    return () => browser.storage.onChanged.removeListener(listener);
  },
};
