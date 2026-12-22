import { useAccountReady } from '../../hooks/use-account-ready';
import { useAuth } from '../../hooks/use-auth';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useSyncSettings } from '../../hooks/use-sync-settings';
import { useWorkspace } from '../../hooks/use-workspace';
import { accountStripState, maskEmail } from '../../domain/account-state';
import { AccountStrip } from '../account-strip/account-strip';

/** Selects the account strip of the popup from the account and the device library. */
export function PopupAccountStrip() {
  const { account, busy, signIn } = useAuth();
  const ready = useAccountReady();
  const { syncSettings } = useSyncSettings();
  const { state } = useWorkspace();
  const { loaded, stripDismissal, dismissStrip } = useInterfacePreferences();
  const entries = state.rows.length;
  const strip = ready
    ? accountStripState({
        signedIn: !!account,
        issue: syncSettings?.accountIssue ?? null,
        known: !!syncSettings?.known && !!state.repository && loaded,
        dismissal: stripDismissal,
        entries,
        now: Date.now(),
      })
    : null;

  if (!strip) return null;

  return (
    <AccountStrip
      state={strip}
      email={maskEmail(syncSettings?.bindingEmail ?? null)}
      busy={busy || !!syncSettings?.working}
      error={syncSettings?.error}
      onSignIn={() => void signIn()}
      onClose={() => dismissStrip({ at: Date.now(), entries })}
      onSwitch={() => syncSettings?.switchLibrary?.()}
      onMerge={() => syncSettings?.mergeLibrary?.()}
    />
  );
}
