import { useEffect, useRef } from 'react';
import { ApiErrorCode, MarkDecisionRejection } from '@filecab/contracts';
import { useTranslation, useWorkspace } from '@filecab/library';
import {
  MarkDecisionSyncPhase,
  closeLocalDatabase,
  openWebsiteLocalDatabase,
  startMarkDecisionSync,
  type MarkDecisionSync,
  type SyncBinding,
} from '@filecab/local-library';
import { subscribeSyncPhase } from '../sync-phase';
import { markDecisionTransport } from './mark-decision-transport';

/**
 * Runs the private decision sync while the library of the signed-in owner replicates, so a session
 * lock, a sign-out or an account deletion stops it. It follows the library sync phase of this tab.
 */
export function useMarkDecisionSync(binding: SyncBinding | null, active: boolean) {
  const { t } = useTranslation();
  const { toast } = useWorkspace();
  // The sync outlives a render, so it reads the current toast and texts.
  const notify = useRef({ t, toast });
  notify.current = { t, toast };

  useEffect(() => {
    if (!binding || !active) return;

    let stopped = false;
    let sync: MarkDecisionSync | undefined;
    let unsubscribe: (() => void) | undefined;
    const opened = openWebsiteLocalDatabase();
    void opened
      .then((database) => {
        if (stopped) return;

        const started = startMarkDecisionSync(database, binding, markDecisionTransport, {
          // A rejected write has the server value again. Tell the owner why the mark went away.
          onRejected: (rejected) => {
            if (rejected.some(({ reason }) => reason === MarkDecisionRejection.ActiveEntry))
              notify.current.toast(notify.current.t('quickMarkingDecisionActiveEntry'), true);
          },
          onStatus: (status) => {
            if (
              status.phase === MarkDecisionSyncPhase.Failed &&
              status.error === ApiErrorCode.MarkDecisionLimit
            )
              notify.current.toast(notify.current.t('quickMarkingDecisionLimit'), true);
          },
        });
        sync = started;
        unsubscribe = subscribeSyncPhase((phase) => started.libraryStatus(phase));
      })
      // Without the collections, the decisions wait for the next page load.
      .catch(() => {});

    return () => {
      stopped = true;
      unsubscribe?.();
      sync?.stop();
      void opened.then(closeLocalDatabase, () => {});
    };
  }, [binding?.ownerId, binding?.generation, active]);
}
