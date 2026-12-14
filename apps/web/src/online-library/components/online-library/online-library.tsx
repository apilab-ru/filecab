import { useTranslation, useInterfacePreferences } from '@filecab/library';

import { useWorkspace } from '@filecab/library';
import { onlineWorkspaceRepository } from '../../workspace-repository';
import { useEffect, useMemo } from 'react';
import { useMutationState, useQuery } from '@tanstack/react-query';
import type { OwnerSnapshot } from '@filecab/contracts';
import { LibraryBrowser, LibraryNoticeKind, useSyncSettings } from '@filecab/library';
import type { LibraryContentProps, LibraryNotice } from '@filecab/library';
import { API_ORIGIN, currentAccount } from '../../../auth/session';
import { applyPendingChanges } from '../../pending-changes';
import type { PendingChange } from '../../models/pending-change';

/** Reads the complete owner snapshot online without creating a second local library. */
export function OnlineLibrary({ category }: LibraryContentProps) {
  const { t } = useTranslation();
  const workspace = useWorkspace();
  const { locale } = useInterfacePreferences();
  const { setSyncSettings } = useSyncSettings();
  const account = useQuery({
    queryKey: ['account'],
    queryFn: ({ signal }) => currentAccount(signal),
  });
  const library = useQuery({
    queryKey: ['library', account.data?.ownerId],
    enabled: !!account.data,
    // The snapshot is large. Settings Refresh and saved edits reload it, so focus does not.
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(`${API_ORIGIN}/api/v1/library`, {
        credentials: 'include',
        signal,
      });

      if (!response.ok) throw new Error('Library unavailable');

      return (await response.json()) as OwnerSnapshot;
    },
  });

  // Entry mutations carry their change as variables. Other mutations carry none.
  const pending = useMutationState({
    filters: { mutationKey: ['library', account.data?.ownerId], status: 'pending' },
    select: (mutation) => mutation.state.variables as PendingChange | undefined,
  });
  // The mutation state keeps equal results, so the rows change only when a change does.
  const entries = useMemo(
    () =>
      library.data
        ? applyPendingChanges(
            library.data.entries,
            pending.filter((change): change is PendingChange => Boolean(change)),
          )
        : [],
    [library.data, pending],
  );

  const adapter = useMemo(
    () => (account.data ? onlineWorkspaceRepository(account.data.ownerId) : null),
    [account.data?.ownerId],
  );
  useEffect(() => {
    workspace.register({
      scope: `website:${account.data?.ownerId ?? 'guest'}`,
      rows: entries.map((entry) => ({ entry, version: entry.serverVersion })),
      repository: library.data ? adapter : null,
    });
  }, [account.data?.ownerId, entries, library.data, adapter, workspace.register]);

  useEffect(() => {
    let description: string = t('syncSignIn');

    if (account.data) description = t('onlineRefresh');

    if (library.error) description = t('libraryLoadFailed');

    setSyncSettings({
      enabled: !!account.data,
      working: library.isFetching,
      online: true,
      lastSuccess: library.dataUpdatedAt || null,
      message: description,
      refresh: () => {
        void library.refetch();
      },
    });

    return () => setSyncSettings(null);
  }, [
    setSyncSettings,
    account.data?.ownerId,
    library.isFetching,
    library.dataUpdatedAt,
    library.error,
    locale,
    t,
  ]);

  let notice: LibraryNotice | undefined;

  if (account.isSuccess && !account.data) notice = { kind: LibraryNoticeKind.SignedOut };

  // A failed refresh keeps the loaded library. Settings shows that failure.
  if ((account.isError && !account.data) || (library.isError && !library.data))
    notice = {
      kind: LibraryNoticeKind.LoadFailed,
      onRetry: () => {
        void (account.data ? library.refetch() : account.refetch());
      },
    };

  return (
    <LibraryBrowser
      category={category}
      key={`${account.data?.ownerId ?? 'guest'}:${category}`}
      notice={notice}
      loading={account.isPending || (!!account.data && library.isPending)}
    />
  );
}
