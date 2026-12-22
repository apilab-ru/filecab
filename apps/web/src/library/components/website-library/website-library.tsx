import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  LibraryBrowser,
  LibraryNoticeKind,
  useAuth,
  useLocalStore,
  useWorkspace,
  type LibraryContentProps,
  type LibraryNotice,
} from '@filecab/library';
import {
  LocalLibraryRepository,
  installAccount,
  localWorkspaceRepository,
  readCollection,
  updateBindingEmail,
  type LocalSnapshot,
  type SyncBinding,
} from '@filecab/local-library';
import { currentAccount } from '../../../auth/session';
import {
  completeLibraryDeletion,
  forgetLibrary,
  libraryClosing,
  libraryLifecycle,
  subscribeLibraryLifecycle,
} from '../../library-lifecycle';
import { websiteSyncRequest } from '../../website-transport';
import { WebsiteSync } from '../website-sync/website-sync';

/** Returns the library generation, or -1 while the library closes for deletion. */
function openGeneration(): number {
  return libraryClosing() ? -1 : libraryLifecycle().generation;
}

/**
 * Shows the local-first website library. A guest uses an unbound library. The first sign-in
 * installs the account library. A bound library stays private and locked until its owner signs in.
 */
export function WebsiteLibrary({ category }: LibraryContentProps) {
  const workspace = useWorkspace();
  const { extensionSignIn, signInWithExtension } = useAuth();
  const generation = useSyncExternalStore(subscribeLibraryLifecycle, openGeneration);
  const account = useQuery({
    queryKey: ['account'],
    queryFn: ({ signal }) => currentAccount(signal),
  });
  const ownerId = account.data?.ownerId ?? null;
  const [
    { attempt, repository, snapshot, binding, failed, installing, installAttempt, installFailed },
    {
      attempt: setAttempt,
      repository: setRepository,
      snapshot: setSnapshot,
      binding: setBinding,
      failed: setFailed,
      installing: setInstalling,
      installAttempt: setInstallAttempt,
      installFailed: setInstallFailed,
    },
  ] = useLocalStore(() => ({
    attempt: 0,
    repository: null as LocalLibraryRepository | null,
    snapshot: null as LocalSnapshot | null,
    /** Undefined until the binding is read. Null for an unbound guest library. */
    binding: undefined as SyncBinding | null | undefined,
    failed: false,
    installing: false,
    installAttempt: 0,
    installFailed: false,
  }));

  useEffect(() => {
    setRepository(null);
    setSnapshot(null);
    setBinding(undefined);
    setFailed(false);

    if (generation < 0) return;

    let active = true;
    let opened: LocalLibraryRepository | undefined;
    let unsubscribe: (() => void) | undefined;

    void completeLibraryDeletion()
      .then(() => LocalLibraryRepository.open())
      .then(async (local) => {
        if (!active) {
          await local.close();

          return;
        }

        opened = local;
        setRepository(local);
        unsubscribe = local.observe(
          (value) => {
            void readCollection(local.database.binding)
              .then(([saved]) => {
                if (!active) return;

                setSnapshot(value);
                setBinding(saved ?? null);
              })
              .catch(() => {
                if (active) setFailed(true);
              });
          },
          () => {
            if (active) setFailed(true);
          },
        );
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      unsubscribe?.();
      void opened?.close();
    };
  }, [generation, attempt]);

  // The first sign-in installs the account library and keeps the guest entries.
  useEffect(() => {
    setInstallFailed(false);

    if (!repository || binding !== null || !ownerId) return;

    const controller = new AbortController();

    setInstalling(true);
    installAccount(repository.database, account.data!, websiteSyncRequest, controller.signal)
      .catch(() => {
        if (!controller.signal.aborted) setInstallFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setInstalling(false);
      });

    return () => {
      controller.abort();
      setInstalling(false);
    };
  }, [repository, binding === null, ownerId, installAttempt]);

  // The account of the binding signed in, so the binding gets its current email.
  useEffect(() => {
    if (!repository || !account.data || binding?.ownerId !== account.data.ownerId) return;

    // The email is display data only, so a failed write waits for the next page load.
    void updateBindingEmail(repository.database, account.data).catch(() => {});
  }, [repository, binding?.ownerId, account.data?.ownerId, account.data?.email]);

  let notice: LibraryNotice | undefined;

  if (binding && account.isSuccess && !ownerId)
    notice = {
      kind: LibraryNoticeKind.Locked,
      onExtensionSignIn:
        extensionSignIn && signInWithExtension ? () => void signInWithExtension() : undefined,
    };

  if (binding && ownerId && binding.ownerId !== ownerId)
    notice = { kind: LibraryNoticeKind.OtherAccount, onSwitch: () => void forgetLibrary() };

  if (binding && account.isError && !account.data)
    notice = {
      kind: LibraryNoticeKind.LoadFailed,
      onRetry: () => void account.refetch(),
    };

  if (installFailed && binding === null && ownerId)
    notice = {
      kind: LibraryNoticeKind.LoadFailed,
      onRetry: () => setInstallAttempt((value) => value + 1),
    };

  if (failed)
    notice = {
      kind: LibraryNoticeKind.LoadFailed,
      onRetry: () => setAttempt((value) => value + 1),
    };

  // A bound library stays private until the session shows that it belongs to its owner.
  const ready =
    !notice &&
    !!repository &&
    !!snapshot &&
    binding !== undefined &&
    !installing &&
    (binding ? binding.ownerId === ownerId : !account.isPending && !ownerId);
  const adapter = useMemo(
    () => (repository && snapshot ? localWorkspaceRepository(repository, snapshot.scope) : null),
    [repository, snapshot?.scope],
  );

  useEffect(() => {
    workspace.register({
      // A locked library has its own scope, so its drafts close.
      scope: ready && snapshot ? `website:${snapshot.scope}` : 'website:closed',
      rows:
        ready && snapshot
          ? snapshot.rows
              .filter((row) => !row.entry.deleted)
              .map((row) => ({ entry: row.entry, version: String(row.localRevision) }))
          : [],
      repository: ready ? adapter : null,
    });
  }, [ready, snapshot, adapter, workspace.register]);

  return (
    <>
      <LibraryBrowser
        category={category}
        key={`${ready ? (snapshot?.scope ?? '') : 'closed'}:${category}`}
        notice={notice}
        loading={!ready}
      />
      {repository && snapshot && binding !== undefined && !notice && (
        <WebsiteSync
          repository={repository}
          snapshot={snapshot}
          binding={binding}
          ownerId={ownerId}
        />
      )}
    </>
  );
}
