import { useEffect, useState } from 'react';
import { useAccountReady } from './use-account-ready';
import { useAuth } from './use-auth';
import { useInterfacePreferences } from './use-interface-preferences';
import { useSyncSettings } from './use-sync-settings';
import { useWorkspace } from './use-workspace';

/**
 * Selects the welcome view: no credentials, an empty unbound library and a first time. The view
 * counts as shown as soon as it opens, and it stays open until the owner closes it or signs in.
 */
export function useFirstRun() {
  const { account } = useAuth();
  const ready = useAccountReady();
  const { syncSettings } = useSyncSettings();
  const { state } = useWorkspace();
  const { loaded, welcomeShown, markWelcomeShown } = useInterfacePreferences();
  const [open, setOpen] = useState(false);
  const eligible =
    ready &&
    !account &&
    loaded &&
    !welcomeShown &&
    !!syncSettings?.known &&
    !syncSettings.accountIssue &&
    !!state.repository &&
    state.rows.length === 0;

  useEffect(() => {
    if (!eligible) return;

    setOpen(true);
    markWelcomeShown();
  }, [eligible]);

  return { shown: open && !account, close: () => setOpen(false) };
}
