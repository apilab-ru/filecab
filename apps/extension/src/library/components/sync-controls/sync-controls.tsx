import {
  SyncAccountIssue,
  SyncDisplayStatus,
  maskEmail,
  useTranslation,
  useInterfacePreferences,
} from '@filecab/library';
import '../../styles/library-controls-shared.scss';
import './sync-controls.scss';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocalStore, useSyncSettings } from '@filecab/library';
import { ApiErrorCode, SyncErrorCode, type AccountInfo } from '@filecab/contracts';
import { browser } from 'wxt/browser';
import type { AuthReply } from '../../../auth/worker';
import {
  EXTENSION_SYNC_MESSAGES,
  PHASE_DISPLAY_STATUSES,
  type SyncControlsProps,
} from './model-sync-controls';
import {
  SYNC_PHASE_MESSAGES,
  SyncError,
  linkDevice,
  observeBindingOwner,
  readCollection,
  requestSyncRefresh,
  runLibrarySync,
  type AccountSwitch,
  type SyncBinding,
  type SyncIssue,
  type SyncStatus,
} from '@filecab/local-library';
import { reconcileReset, switchAccount } from '../../extension-sync';
import { syncRequest } from '../../sync-transport';
import { API_ORIGIN } from '../../../auth/connection';
import { Button, ConfirmDialog } from '@filecab/ui';

/** Selects the status message of the own library in recovery priority order. */
function synchronizationMessage(binding: SyncBinding | null, status: SyncStatus): string {
  if (!binding) return 'syncSignIn';

  if (binding.phase !== 'linked') return 'Synchronization paused: history reset requires recovery.';

  if (status.phase === 'failed')
    return (
      EXTENSION_SYNC_MESSAGES[status.error ?? SyncErrorCode.RequestFailed] ??
      EXTENSION_SYNC_MESSAGES[SyncErrorCode.RequestFailed]!
    );

  return SYNC_PHASE_MESSAGES[status.phase];
}

/** Selects the status that the popup account menu shows. */
function displayStatus(
  binding: SyncBinding | null,
  own: boolean,
  status: SyncStatus,
): SyncDisplayStatus {
  if (!binding) return SyncDisplayStatus.Syncing;

  if (!own || binding.phase !== 'linked') return SyncDisplayStatus.Paused;

  return PHASE_DISPLAY_STATUSES[status.phase];
}

/** Shows account linking, network state and durable recovery without remounting the editor. */
export function SyncControls({ repository, snapshot }: SyncControlsProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const { setSyncSettings, syncPanel } = useSyncSettings();
  const database = repository.database;
  const [
    {
      account,
      accountChecked,
      binding,
      issues,
      loaded,
      status,
      lastSuccess,
      busy,
      message,
      rejectionOpen,
      resolutionChoices,
    },
    {
      account: setAccount,
      accountChecked: setAccountChecked,
      binding: setBinding,
      issues: setIssues,
      loaded: setLoaded,
      status: setStatus,
      lastSuccess: setLastSuccess,
      busy: setBusy,
      message: setMessage,
      rejectionOpen: setRejectionOpen,
      resolutionChoices: setResolutionChoices,
    },
  ] = useLocalStore(() => ({
    account: null as AccountInfo | null,
    /** The worker answered, so a missing account means signed out. */
    accountChecked: false,
    binding: null as SyncBinding | null,
    issues: [] as SyncIssue[],
    /** The binding was read from storage, so a missing binding means an unlinked device. */
    loaded: false,
    status: { phase: 'idle' } as SyncStatus,
    lastSuccess: null as number | null,
    busy: false,
    message: '',
    rejectionOpen: false,
    resolutionChoices: {} as Record<string, 'device' | 'server'>,
  }));
  const seenValidationIds = useRef(new Set<string>());
  // The device library belongs to another account until the owner chooses to switch or merge.
  const mismatch = !!account && !!binding && binding.ownerId !== account.ownerId;

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const reply = (await browser.runtime.sendMessage({ action: 'auth.status' })) as AuthReply;

        if (active) setAccount(reply?.account ?? null);
      } catch {
        if (active) setAccount(null);
      }

      if (active) setAccountChecked(true);
    };
    const changed = (message: unknown) => {
      if (
        typeof message === 'object' &&
        message !== null &&
        'action' in message &&
        message.action === 'auth.changed'
      )
        void refresh();
    };
    browser.runtime.onMessage.addListener(changed);
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 30000);

    return () => {
      active = false;
      clearInterval(timer);
      browser.runtime.onMessage.removeListener(changed);
    };
  }, []);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [bindings, saved] = await Promise.all([
          readCollection(database.binding),
          readCollection(database.issues),
        ]);

        if (active) {
          setBinding(bindings[0] ?? null);
          setIssues(saved);
          setLoaded(true);
        }
      } catch {
        if (active)
          setMessage('Synchronization storage could not be read. Existing data is preserved.');
      }
    };
    const subscriptions = [
      database.binding.find().$.subscribe(() => {
        void load();
      }),
      database.issues.find().$.subscribe(() => {
        void load();
      }),
    ];

    return () => {
      active = false;
      subscriptions.forEach((subscription) => subscription.unsubscribe());
    };
  }, [database]);
  // The worker keeps a copy of the binding owner to refuse shared sign-ins of another account.
  useEffect(
    () =>
      observeBindingOwner(database, (ownerId) => {
        void browser.runtime.sendMessage({ action: 'auth.binding', ownerId }).catch(() => {});
      }),
    [database],
  );
  useEffect(() => {
    setLastSuccess(null);
  }, [account?.ownerId, binding?.generation]);
  useEffect(() => {
    if (!loaded || !account || (binding && binding.ownerId !== account.ownerId)) return;

    // Links an unlinked device. For the bound account, stores a new email.
    void linkDevice(database, account).catch(() =>
      setMessage('The operation failed. Your local data is preserved.'),
    );
  }, [database, loaded, binding, account?.ownerId, account?.email]);

  useEffect(() => {
    if (!binding || binding.phase !== 'linked' || binding.ownerId !== account?.ownerId) return;

    return runLibrarySync(database, binding, syncRequest, API_ORIGIN, (value, success) => {
      setStatus(value);

      if (success !== undefined) setLastSuccess(success);
    });
  }, [database, binding?.ownerId, binding?.generation, binding?.phase, account?.ownerId]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(
        error instanceof SyncError
          ? (EXTENSION_SYNC_MESSAGES[error.code] ??
              'The operation failed. Your local data is preserved.')
          : 'The operation failed or the entry changed. Reload and review before trying again.',
      );
    } finally {
      setBusy(false);
    }
  };
  const changeAccount = (mode: AccountSwitch) => {
    if (account)
      void run(() => switchAccount(database, account.ownerId, undefined, undefined, mode));
  };
  const own = binding?.ownerId === account?.ownerId;
  const visibleIssues = mismatch
    ? []
    : issues.filter((issue) => issue.ownerId === binding?.ownerId);
  const validationIssues = visibleIssues.filter((issue) => issue.kind === 'validation');
  const rejectedEntry = status.diagnostic?.entryId
    ? snapshot.rows.find((row) => row.entryId === status.diagnostic?.entryId)?.entry
    : undefined;

  const validationKey = validationIssues.map((issue) => issue.id).join();

  useEffect(() => {
    if (status.phase === 'failed' && status.error === ApiErrorCode.ValidationError)
      setRejectionOpen(true);
  }, [status.phase, status.error, status.diagnostic?.entryId]);

  // Push succeeds when the server rejects only some rows, so open the dialog for each
  // newly retained rejection; "Decide later" keeps it closed until another one appears.
  useEffect(() => {
    const added = validationIssues.some((issue) => !seenValidationIds.current.has(issue.id));
    seenValidationIds.current = new Set(validationIssues.map((issue) => issue.id));

    if (added) setRejectionOpen(true);
  }, [validationKey]);

  useEffect(() => {
    const messageKey = synchronizationMessage(binding, status);
    let descriptionText: string = t(messageKey, { defaultValue: messageKey });

    if (!binding && account) descriptionText = t('syncLinking');

    // The signed-out and the other-account library share one paused text.
    if (binding && !own) {
      const email = maskEmail(binding.email ?? null) ?? t('anotherAccount');
      descriptionText = `${t('syncPausedTitle')} ${t('libraryBelongsTo', { email })}`;
    }

    let accountIssue: SyncAccountIssue | null = null;

    if (accountChecked && !account && binding) accountIssue = SyncAccountIssue.SyncPaused;

    if (mismatch) accountIssue = SyncAccountIssue.AccountConflict;

    setSyncSettings({
      accountIssue,
      bindingEmail: binding?.email ?? null,
      known: accountChecked && loaded,
      status: displayStatus(binding, own, status),
      error: message ? t(message, { defaultValue: message }) : undefined,
      switchLibrary: mismatch ? () => changeAccount('replace') : undefined,
      mergeLibrary: mismatch ? () => changeAccount('merge') : undefined,
      enabled: !!account && own && binding?.phase === 'linked',
      working: busy || (!binding && !!account),
      online: false,
      message: descriptionText,
      lastSuccess: own ? lastSuccess : null,
      refresh: requestSyncRefresh,
    });

    return () => setSyncSettings(null);
  }, [
    setSyncSettings,
    account?.ownerId,
    accountChecked,
    loaded,
    message,
    binding?.ownerId,
    binding?.email,
    binding?.phase,
    status.phase,
    status.error,
    own,
    mismatch,
    busy,
    lastSuccess,
    locale,
    t,
  ]);

  const section = (
    <section className="library-sync" aria-label={t('Account synchronization')}>
      {mismatch && (
        // The status line above explains the choice.
        <div className="library-sync__choices">
          <Button disabled={busy} onClick={() => changeAccount('replace')}>
            {t('syncSwitchLibrary')}
          </Button>
          <Button disabled={busy} onClick={() => changeAccount('merge')}>
            {t('syncMergeLibrary')}
          </Button>
        </div>
      )}
      {binding && own && status.phase === 'failed' && status.diagnostic && (
        <p className="library-sync__diagnostic">
          {t('Code:')} {status.diagnostic.code}
          {status.diagnostic.operation && ` · ${t('Operation')}: ${status.diagnostic.operation}`}
          {status.diagnostic.status && ` · HTTP ${status.diagnostic.status}`}
          {status.diagnostic.correlationId &&
            ` · ${t('Request')} ${status.diagnostic.correlationId}`}
          {status.diagnostic.rxdbCode && ` · RxDB ${status.diagnostic.rxdbCode}`}
        </p>
      )}
      {binding && own && binding.phase !== 'linked' && (
        <div className="library-sync__recovery">
          <p className="local-library__message">
            {t(
              'Recovery saves all current device entries for review, then loads the current account library. Entries absent from the server remain deleted until you deliberately reapply them.',
            )}
          </p>
          <button
            className="local-library__button"
            disabled={busy}
            onClick={() => {
              void run(() => reconcileReset(database, binding.ownerId));
            }}
          >
            {t('Preserve local intent and recover')}
          </button>
        </div>
      )}
      {visibleIssues.length > 0 && (
        <p className="local-library__message">
          {t('reviewCount', { count: visibleIssues.length })}
        </p>
      )}
      {visibleIssues.map((issue) => {
        const row = snapshot.rows.find((candidate) => candidate.entryId === issue.proposed.entryId);

        return (
          <details className="library-sync__issue" key={issue.id}>
            <summary className="library-sync__summary">
              {t(issue.kind === 'reset' ? 'Saved before history reset' : 'Rejected local edit')}:{' '}
              {issue.proposed.userTitle || t('Untitled')}
            </summary>
            <pre className="library-sync__intent">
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
            <button
              className="local-library__button"
              disabled={busy || !own || binding?.phase !== 'linked' || !row}
              onClick={() => {
                void run(async () => {
                  await repository.reapplyIssue(issue.id, issue.ownerId, row!.localRevision);
                });
              }}
            >
              {t('Reapply this saved edit')}
            </button>
            <button
              className="local-library__button"
              disabled={busy || !own}
              onClick={() => {
                void run(async () => {
                  await database.issues.findOne(issue.id).remove();
                });
              }}
            >
              {t('Dismiss saved edit')}
            </button>
          </details>
        );
      })}
      {message && (
        <p className="local-library__error" role="alert">
          {t(message, { defaultValue: message })}
        </p>
      )}
    </section>
  );

  return (
    <>
      {syncPanel && createPortal(section, syncPanel)}
      <ConfirmDialog
        open={rejectionOpen}
        onOpenChange={setRejectionOpen}
        title={t('Resolve synchronization items')}
        description={t(
          'Choose which version to keep for each rejected item. You can apply one choice to all items.',
        )}
      >
        {validationIssues.length > 0 && (
          <div className="library-sync__rejection">
            <div className="library-sync__bulk-choice">
              <Button
                onClick={() =>
                  setResolutionChoices(
                    Object.fromEntries(validationIssues.map((issue) => [issue.id, 'device'])),
                  )
                }
              >
                {t('Use device data for all')}
              </Button>
              <Button
                onClick={() =>
                  setResolutionChoices(
                    Object.fromEntries(validationIssues.map((issue) => [issue.id, 'server'])),
                  )
                }
              >
                {t('Keep server data for all')}
              </Button>
            </div>
            {validationIssues.map((issue) => {
              const serverCopy = issue.conflict.serverDocument;

              return (
                <fieldset className="library-sync__resolution" key={issue.id}>
                  <legend>{issue.proposed.userTitle || t('Untitled')}</legend>
                  {issue.problem && (
                    <p className="library-sync__problem">
                      {issue.problem.path.join('.')}: {issue.problem.message}
                    </p>
                  )}
                  <label className="library-sync__choice">
                    <input
                      type="radio"
                      name={`resolve-${issue.id}`}
                      checked={resolutionChoices[issue.id] === 'device'}
                      onChange={() =>
                        setResolutionChoices((current) => ({ ...current, [issue.id]: 'device' }))
                      }
                    />
                    <span>{t('Use this device copy')}</span>
                  </label>
                  <label className="library-sync__choice">
                    <input
                      type="radio"
                      name={`resolve-${issue.id}`}
                      checked={resolutionChoices[issue.id] === 'server'}
                      onChange={() =>
                        setResolutionChoices((current) => ({ ...current, [issue.id]: 'server' }))
                      }
                    />
                    <span>
                      {serverCopy
                        ? t('Keep the server copy')
                        : t('Remove from this device; no server copy exists')}
                    </span>
                  </label>
                </fieldset>
              );
            })}
          </div>
        )}
        {validationIssues.length === 0 && rejectedEntry && (
          <div className="library-sync__rejection">
            <strong>{rejectedEntry.userTitle || t('Untitled')}</strong>
            <p>{t('Validation details are unavailable. Retry to identify the rejected item.')}</p>
          </div>
        )}
        {validationIssues.length === 0 && !rejectedEntry && (
          <p>{t('Validation details are unavailable. Retry to identify the rejected item.')}</p>
        )}
        <Button
          disabled={
            validationIssues.length === 0 ||
            validationIssues.some((issue) => !resolutionChoices[issue.id]) ||
            busy
          }
          onClick={() => {
            void run(async () => {
              for (const issue of validationIssues) {
                const current = snapshot.rows.find((row) => row.entryId === issue.proposed.entryId);
                await repository.resolveValidationIssue(
                  issue.id,
                  issue.ownerId,
                  current?.localRevision ?? null,
                  resolutionChoices[issue.id]!,
                );
              }
              setRejectionOpen(false);
              setResolutionChoices({});
              requestSyncRefresh();
            });
          }}
        >
          {t('Complete resolution and sync')}
        </Button>
        {validationIssues.length === 0 && (
          <Button
            onClick={() => {
              setRejectionOpen(false);
              requestSyncRefresh();
            }}
          >
            {t('Retry synchronization')}
          </Button>
        )}
        <Button disabled={busy} onClick={() => setRejectionOpen(false)}>
          {t('Decide later')}
        </Button>
      </ConfirmDialog>
    </>
  );
}
