import type { InterfacePreferences, PreferenceStorage } from './interface-preferences';

export { Theme } from './theme';
export { LibraryMode } from './library-mode';

export type { InterfacePreferences, PreferenceStorage } from './interface-preferences';

const STORAGE_KEY = 'filecab-interface';

/** The hint ID of each older stored hint flag. `mark-swipe` is `MARK_SWIPE_HINT_ID`. */
const LEGACY_HINT_FIELDS = { markHintShown: 'mark-swipe' } as const;

/** The stored record, which can also hold older hint flags. */
type StoredPreferences = InterfacePreferences &
  Partial<Record<keyof typeof LEGACY_HINT_FIELDS, boolean>>;

/** Returns the dismissed hints of a stored record, with the hints of its older flags. */
function storedHints(value: StoredPreferences): string[] {
  const hints = new Set(Array.isArray(value.dismissedHints) ? value.dismissedHints : []);

  for (const [field, id] of Object.entries(LEGACY_HINT_FIELDS))
    if (value[field as keyof typeof LEGACY_HINT_FIELDS]) hints.add(id);

  return [...hints];
}

/** Reads the website's non-sensitive preference record, falling back after unavailable storage. */
function readWebsitePreferences(): InterfacePreferences {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as StoredPreferences;

    return { locale: value.locale, theme: value.theme, dismissedHints: storedHints(value) };
  } catch {
    return {};
  }
}

export const websitePreferences: PreferenceStorage = {
  read: async () => readWebsitePreferences(),
  write: async (patch) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readWebsitePreferences(), ...patch }));
  },
  subscribe: (changed) => {
    const listener = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) changed(readWebsitePreferences());
    };
    window.addEventListener('storage', listener);

    return () => window.removeEventListener('storage', listener);
  },
};
