import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { SyncErrorCode } from '@filecab/contracts';
import {
  SYNC_MESSAGES,
  SYNC_PHASE_MESSAGES,
  SyncError,
  reconcileReset,
  requestSyncRefresh,
  runLibrarySync,
  readCollection,
  type SyncIssue,
  type SyncStatus,
} from '@filecab/local-library';
import {
  useInterfacePreferences,
  useLocalStore,
  useSyncSettings,
  useTranslation,
} from '@filecab/library';
import { Button } from '@filecab/ui';
import { API_ORIGIN } from '../../../auth/session';
import { websiteSyncRequest } from '../../website-transport';
import { publishSyncPhase } from '../../sync-phase';
import type { WebsiteSyncProps } from './model-website-sync';
import './website-sync.scss';

/** Selects the translation key of the replication state of a linked library. */
function statusMessage(status: SyncStatus, linked: boolean): string {
  if (!linked) return 'Synchronization paused: history reset requires recovery.';

  if (status.phase === 'failed')
    return (
      SYNC_MESSAGES[status.error ?? SyncErrorCode.RequestFailed] ??
      SYNC_MESSAGES[SyncErrorCode.RequestFailed]!
    );

  return SYNC_PHASE_MESSAGES[status.phase];
}

/**
 * Replicates the website library of the signed-in owner and shows its state in Settings: the
 * status, the diagnostic, the history reset recovery and the saved edits to review.
 */
export function WebsiteSync({ repository, snapshot, binding, ownerId }: WebsiteSyncProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { setSyncSettings, syncPanel } = useSyncSettings();
  const database = repository.database;
  const own = binding !== null && binding.ownerId === ownerId;
  const [
    { issues, status, lastSuccess, busy, message },
    {
      issues: setIssues,
      status: setStatus,
      lastSuccess: setLastSuccess,
      busy: setBusy,
      message: setMessage,
    },
  ] = useLocalStore(() => ({
    issues: [] as SyncIssue[],
    status: { phase: 'idle' } as SyncStatus,
    lastSuccess: null as number | null,
    busy: false,
    message: '',
  }));

  useEffect(() => {
    let active = true;
    const load = () => {
      readCollection(database.issues)
        .then((saved) => {
          if (active) setIssues(saved);
        })
        .catch(() => {
          if (active)
            setMessage('Synchronization storage could not be read. Existing data is preserved.');
        });
    };
    const subscription = database.issues.find().$.subscribe(load);

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [database]);

  useEffect(() => {
    setLastSuccess(null);
  }, [binding?.ownerId, binding?.generation]);

  useEffect(() => {
    if (!binding || !own || binding.phase !== 'linked') return;

    const stop = runLibrarySync(
      database,
      binding,
      websiteSyncRequest,
      API_ORIGIN,
      (value, success) => {
        setStatus(value);
        publishSyncPhase(value.phase);

        if (success !== undefined) setLastSuccess(success);
      },
    );

    return () => {
      stop();
      // Other syncs wait until the next library sync reports.
      publishSyncPhase('syncing');
    };
  }, [database, binding?.ownerId, binding?.generation, binding?.phase, own]);

  useEffect(() => {
    let description: string = t('syncSignIn');

    if (ownerId && !binding) description = t('websiteSyncLinking');

    if (own) {
      const key = statusMessage(status, binding.phase === 'linked');
      description = t(key, { defaultValue: key });
    }

    setSyncSettings({
      // The website locks a library of another account, or of a signed-out owner.
      accountIssue: null,
      bindingEmail: binding?.email ?? null,
      enabled: own && binding.phase === 'linked',
      working: busy || (!!ownerId && !binding),
      online: false,
      message: description,
      lastSuccess: own ? lastSuccess : null,
      refresh: requestSyncRefresh,
    });

    return () => setSyncSettings(null);
  }, [
    setSyncSettings,
    ownerId,
    binding?.ownerId,
    binding?.email,
    binding?.phase,
    own,
    status.phase,
    status.error,
    busy,
    lastSuccess,
    locale,
    t,
  ]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(
        error instanceof SyncError
          ? (SYNC_MESSAGES[error.code] ?? 'The operation failed. Your local data is preserved.')
          : 'The operation failed or the entry changed. Reload and review before trying again.',
      );
    } finally {
      setBusy(false);
    }
  };
  const visibleIssues = own ? issues.filter((issue) => issue.ownerId === binding.ownerId) : [];
  const diagnostic = own && status.phase === 'failed' ? status.diagnostic : undefined;

  if (!syncPanel) return null;

  return createPortal(
    <section className="website-sync" aria-label={t('Account synchronization')}>
      {diagnostic && (
        <p className="website-sync__diagnostic">
          {t('Code:')} {diagnostic.code}
          {diagnostic.operation && ` · ${t('Operation')}: ${diagnostic.operation}`}
          {diagnostic.status && ` · HTTP ${diagnostic.status}`}
          {diagnostic.correlationId && ` · ${t('Request')} ${diagnostic.correlationId}`}
          {diagnostic.rxdbCode && ` · RxDB ${diagnostic.rxdbCode}`}
        </p>
      )}
      {own && binding.phase !== 'linked' && (
        <div className="website-sync__recovery">
          <p className="website-sync__text">
            {t(
              'Recovery saves all current device entries for review, then loads the current account library. Entries absent from the server remain deleted until you deliberately reapply them.',
            )}
          </p>
          <Button
            disabled={busy}
            onClick={() =>
              void run(() => reconcileReset(database, binding.ownerId, websiteSyncRequest))
            }
          >
            {t('Preserve local intent and recover')}
          </Button>
        </div>
      )}
      {visibleIssues.length > 0 && (
        <p className="website-sync__text">{t('reviewCount', { count: visibleIssues.length })}</p>
      )}
      {visibleIssues.map((issue) => {
        const row = snapshot.rows.find((candidate) => candidate.entryId === issue.proposed.entryId);

        return (
          <details className="website-sync__issue" key={issue.id}>
            <summary className="website-sync__summary">
              {t(issue.kind === 'reset' ? 'Saved before history reset' : 'Rejected local edit')}:{' '}
              {issue.proposed.userTitle || t('Untitled')}
            </summary>
            <pre className="website-sync__intent">
              {JSON.stringify(
                {
                  category: issue.proposed.category,
                  title: issue.proposed.userTitle,
                  status: issue.proposed.status,
                  progress: issue.proposed.progress,
                  rating: issue.proposed.rating,
                  notes: issue.proposed.comment,
                  sources: issue.proposed.sources.map((source) => source.originalUrl),
                  deleted: issue.proposed.deleted,
                },
                null,
                2,
              )}
            </pre>
            <div className="website-sync__actions">
              <Button
                disabled={busy || binding?.phase !== 'linked' || !row}
                onClick={() =>
                  void run(() =>
                    repository.reapplyIssue(issue.id, issue.ownerId, row!.localRevision),
                  )
                }
              >
                {t('Reapply this saved edit')}
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await database.issues.findOne(issue.id).remove();
                  })
                }
              >
                {t('Dismiss saved edit')}
              </Button>
            </div>
          </details>
        );
      })}
      {message && (
        <p className="website-sync__error" role="alert">
          {t(message, { defaultValue: message })}
        </p>
      )}
    </section>,
    syncPanel,
  );
}
