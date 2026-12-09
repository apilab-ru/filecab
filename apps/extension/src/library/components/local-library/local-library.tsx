import { useTranslation } from '@filecab/library';
import '../../styles/library-controls-shared.scss';
import './local-library.scss';

import { useLocalStore } from '@filecab/library';
import {
  CatalogSkeleton,
  LibraryBrowser,
  LibraryLayout,
  LibraryNoticeKind,
} from '@filecab/library';
import type { LibraryContentProps } from '@filecab/library';
import { useWorkspace } from '@filecab/library';
import { localWorkspaceRepository } from '../../workspace-repository';
import { useEffect, useMemo } from 'react';
import { LocalLibraryRepository } from '../../repository';
import type { LocalSnapshot } from '../../models/local-snapshot';
import { SyncControls } from '../sync-controls/sync-controls';

/** Keeps the same durable device library and editor visible across authentication changes. */
export function LocalLibrary({ category }: LibraryContentProps) {
  const { t } = useTranslation();
  const workspace = useWorkspace();
  const [
    { attempt, repository, snapshot, failed },
    { attempt: setAttempt, repository: setRepository, snapshot: setSnapshot, failed: setFailed },
  ] = useLocalStore(() => ({
    attempt: 0,
    repository: null as LocalLibraryRepository | null,
    snapshot: null as LocalSnapshot | null,
    failed: false,
  }));

  useEffect(() => {
    let active = true;
    let opened: LocalLibraryRepository | undefined;
    let unsubscribe: (() => void) | undefined;

    setRepository(null);
    setSnapshot(null);
    setFailed(false);

    void LocalLibraryRepository.open()
      .then(async (local) => {
        if (!active) {
          await local.close();

          return;
        }

        opened = local;
        setRepository(local);
        unsubscribe = local.observe(
          (value) => {
            setSnapshot(value);
          },
          () => {
            setFailed(true);
            setSnapshot(null);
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
  }, [attempt]);

  const adapter = useMemo(
    () => (repository && snapshot ? localWorkspaceRepository(repository, snapshot.scope) : null),
    [repository, snapshot?.scope],
  );
  useEffect(() => {
    workspace.register({
      scope: snapshot?.scope ?? 'device',
      rows:
        snapshot?.rows
          .filter((row) => !row.entry.deleted)
          .map((row) => ({ entry: row.entry, version: String(row.localRevision) })) ?? [],
      repository: failed ? null : adapter,
    });
  }, [snapshot, adapter, failed, workspace.register]);

  return (
    <section className="local-library" aria-label={t('Local library')}>
      {failed && (
        <div className="local-library__browser">
          <LibraryBrowser
            category={category}
            key={category}
            notice={{
              kind: LibraryNoticeKind.LoadFailed,
              onRetry: () => setAttempt((value) => value + 1),
            }}
          />
        </div>
      )}
      {!failed && (!snapshot || !repository) && (
        <div role="status" aria-label={t('Loading local data…')}>
          <CatalogSkeleton layout={LibraryLayout.Grid} />
        </div>
      )}
      {!failed && snapshot && repository && (
        <>
          <div className="local-library__browser">
            <LibraryBrowser category={category} key={category} />
          </div>
          {/* Replication runs here; its visible section renders in the Settings sync card. */}
          <SyncControls repository={repository} snapshot={snapshot} />
        </>
      )}
    </section>
  );
}
