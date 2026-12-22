import { useCallback, useMemo, useState, type PropsWithChildren } from 'react';
import { SyncSettingsContext } from '../../models/sync-settings-context';
import type { SyncSettings } from '../../models/sync-settings';

const STORAGE_KEY = 'filecab-sync-settings';

/** The saved part of the settings. Account data is live only, so no email stays after sign-out. */
type StoredSyncSettings = Omit<
  SyncSettings,
  | 'refresh'
  | 'accountIssue'
  | 'bindingEmail'
  | 'known'
  | 'status'
  | 'error'
  | 'switchLibrary'
  | 'mergeLibrary'
>;

/** Restores status without reviving a stale working state or unavailable refresh action. */
function readSyncSettings(): SyncSettings | null {
  try {
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? 'null',
    ) as StoredSyncSettings | null;

    if (!stored) return null;

    return {
      ...stored,
      enabled: false,
      working: false,
      refresh: () => undefined,
      accountIssue: null,
      bindingEmail: null,
    };
  } catch {
    return null;
  }
}

/** Persists synchronization status while retaining refresh actions only in memory. */
export function SyncSettingsProvider({ children }: PropsWithChildren) {
  const [syncSettings, updateSettings] = useState(readSyncSettings);
  const [syncPanel, setSyncPanel] = useState<HTMLElement | null>(null);
  const setSyncSettings = useCallback((settings: SyncSettings | null) => {
    updateSettings(settings);
    try {
      if (settings) {
        const {
          accountIssue: _issue,
          bindingEmail: _email,
          known: _known,
          status: _status,
          error: _error,
          ...stored
        } = settings;
        // JSON serialization omits the callbacks.
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Live controls remain usable when browser storage is unavailable.
    }
  }, []);
  const value = useMemo(
    () => ({ syncSettings, setSyncSettings, syncPanel, setSyncPanel }),
    [syncSettings, setSyncSettings, syncPanel],
  );

  return <SyncSettingsContext.Provider value={value}>{children}</SyncSettingsContext.Provider>;
}
