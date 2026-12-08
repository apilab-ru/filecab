import {
  BackupValidationError,
  WorkspaceConflictError,
  type WorkspaceRepository,
} from '@filecab/library';
import { MutationObserver } from '@tanstack/react-query';
import type {
  ApiError,
  Backup,
  BackupPreview,
  CatalogAssociationRequest,
  CatalogRecord,
  Category,
  AccountInfo,
  EntryPatch,
  LibraryImportPreview,
  LibraryImportSummary,
  LibraryMutationResult,
  LibraryMutationPreview,
  CompactServerEntry,
  OwnerSnapshot,
  ServerEntry,
  Snapshot,
} from '@filecab/contracts';
import { emptySnapshot, previewEntryPatch, withSnapshot } from '@filecab/contracts';
import { fetchOwnerRequest, queryClient } from '../auth/session';
import { patchSnapshot } from './patch-snapshot';
import { OPTIMISTIC_VERSION, PendingChangeKind, type PendingChange } from './models/pending-change';

/** Carries the HTTP status of a rejected library request without its response body. */
class LibraryRequestError extends Error {
  constructor(readonly status: number) {
    super('Library request failed');
    this.name = 'LibraryRequestError';
  }
}

/**
 * Sends an owner-bound website mutation through the existing HttpOnly session and CSRF policy.
 * A string `body` is sent as is, so the server validates a backup file without client parsing.
 */
async function ownerRequest<T>(
  ownerId: string,
  path: string,
  body?: unknown,
  method = 'POST',
): Promise<T> {
  const response = await fetchOwnerRequest(ownerId, `/library${path}`, method, body);

  if (response.status === 409) throw new WorkspaceConflictError();

  if (response.status === 400 && path.startsWith('/backup')) {
    const error = (await response.json().catch(() => null)) as ApiError | null;

    throw new BackupValidationError(error?.issues ?? []);
  }

  if (!response.ok) throw new LibraryRequestError(response.status);

  return (await response.json()) as T;
}

/** Builds the entry that a pending create shows until the server returns the stored entry. */
function optimisticEntry(
  entryId: string,
  category: Category,
  fields: EntryPatch,
  catalog: CatalogRecord | undefined,
  now: string,
): ServerEntry {
  const empty: ServerEntry = {
    schemaVersion: 1,
    entryId,
    catalogId: catalog?.catalogId ?? null,
    category,
    userTitle: '',
    status: null,
    rating: 0,
    progress: 0,
    comment: '',
    sources: [],
    snapshot: catalog?.snapshot ?? emptySnapshot(),
    createdAt: now,
    updatedAt: now,
    serverVersion: OPTIMISTIC_VERSION,
    deleted: false,
  };

  return { ...previewEntryPatch(empty, fields), serverVersion: OPTIMISTIC_VERSION };
}

/**
 * Keeps website writes online and puts acknowledged entries into the cached owner snapshot.
 * Entry mutations carry a `PendingChange` as their variables, so the library shows them at once.
 */
export function onlineWorkspaceRepository(ownerId: string): WorkspaceRepository {
  const refresh = () => queryClient.refetchQueries({ queryKey: ['library', ownerId], exact: true });

  const accept = async (entries: ServerEntry[]) => {
    if (queryClient.getQueryData<AccountInfo | null>(['account'])?.ownerId !== ownerId) return;

    // A read that started before the write can hold older data, so it must not replace the patch.
    await queryClient.cancelQueries({ queryKey: ['library', ownerId], exact: true });
    queryClient.setQueryData<OwnerSnapshot>(['library', ownerId], (current) =>
      current ? patchSnapshot(current, entries) : current,
    );
  };
  /**
   * Restores the snapshot of a compact mutation response. A linked entry keeps the given
   * snapshot or the snapshot in the cache. See specs/library-api.md#read-the-library.
   */
  const complete = (entry: CompactServerEntry, known?: Snapshot): ServerEntry =>
    withSnapshot(
      entry,
      known ??
        queryClient
          .getQueryData<OwnerSnapshot>(['library', ownerId])
          ?.entries.find((cached) => cached.entryId === entry.entryId)?.snapshot,
    );
  const mutate = <T>(action: () => Promise<T>, change?: PendingChange) =>
    new MutationObserver<T, Error, PendingChange | undefined>(queryClient, {
      mutationKey: ['library', ownerId],
      mutationFn: action,
    }).mutate(change);
  // Maps `${entryId} ${expectedVersion}` to the version that this page's acknowledged request
  // returned, so a queued request does not conflict with an earlier request of the same page.
  const acknowledged = new Map<string, string>();
  const latestVersion = (entryId: string, version: string) => {
    let latest = version;

    for (let next = acknowledged.get(`${entryId} ${latest}`); next;) {
      latest = next;
      next = acknowledged.get(`${entryId} ${latest}`);
    }

    return latest;
  };
  // Holds the last entry request. Requests go out in order, so a create never passes the delete
  // of an entry that claims the same catalog item.
  let queue: Promise<unknown> = Promise.resolve();
  const mutateEntry = (
    change: PendingChange,
    expectedVersion: string,
    send: (expectedVersion: string) => Promise<CompactServerEntry>,
  ) => {
    const { entryId } = change;
    const previous = queue;
    const request = mutate(async () => {
      await previous;
      const version = latestVersion(entryId, expectedVersion);
      // A create and an Undo hold the entry, so they know its snapshot. Other changes use the cache.
      const entry = complete(
        await send(version),
        change.kind === PendingChangeKind.Create || change.kind === PendingChangeKind.Restore
          ? change.entry.snapshot
          : undefined,
      );
      acknowledged.set(`${entryId} ${version}`, entry.serverVersion);
      // The cache holds the entry before the pending change stops, so the display never flickers.
      await accept([entry]);

      return entry;
    }, change);
    queue = request.catch(() => {});

    return request;
  };

  return {
    async save(entryId, category, fields, row, catalog) {
      const now = new Date().toISOString();

      if (row) {
        await mutateEntry(
          { kind: PendingChangeKind.Update, entryId, patch: fields, at: now },
          row.version,
          (expectedVersion) =>
            ownerRequest<CompactServerEntry>(
              ownerId,
              `/entries/${entryId}`,
              { ...fields, expectedVersion },
              'PATCH',
            ),
        );

        return;
      }

      const entry = optimisticEntry(entryId, category, fields, catalog, now);
      await mutateEntry(
        { kind: PendingChangeKind.Create, entryId, entry },
        OPTIMISTIC_VERSION,
        async () => {
          try {
            return await ownerRequest<CompactServerEntry>(ownerId, '/entries', {
              ...fields,
              entryId,
              category,
              catalogId: catalog?.catalogId ?? null,
            });
          } catch (error) {
            // Only a lost response, a duplicate create or a server failure can hide a saved entry.
            if (error instanceof LibraryRequestError && error.status < 500) throw error;

            let saved: ServerEntry | undefined;
            try {
              saved = await ownerRequest<ServerEntry>(
                ownerId,
                `/entries/${entryId}`,
                undefined,
                'GET',
              );
            } catch {
              /* Preserve the original failure when a durable acknowledgement cannot be established. */
            }

            if (
              !saved ||
              saved.deleted ||
              saved.category !== category ||
              saved.catalogId !== (catalog?.catalogId ?? null) ||
              Object.entries(fields).some(([key, value]) =>
                key === 'sourceUrls'
                  ? JSON.stringify(saved!.sources.map((source) => source.originalUrl)) !==
                    JSON.stringify(value)
                  : saved![key as keyof ServerEntry] !== value,
              )
            )
              throw error;

            return saved;
          }
        },
      );
    },
    async preview(row, catalog, other, fields) {
      const input: CatalogAssociationRequest = {
        entryId: row.entry.entryId,
        expectedVersion: row.version,
        catalogId: catalog.catalogId,
        fields,
        ...(other
          ? { mergeEntryId: other.entry.entryId, mergeExpectedVersion: other.version }
          : {}),
      };
      const preview = await ownerRequest<LibraryMutationPreview>(
        ownerId,
        '/catalog/preview',
        input,
      );

      return {
        changes: preview.changes,
        confirm: async () => {
          const result = await mutate(() =>
            ownerRequest<LibraryMutationResult>(ownerId, '/catalog/apply', {
              ...input,
              previewToken: preview.previewToken,
            }),
          );
          // The survivor shows the snapshot of the chosen catalog record.
          await accept(
            result.entries.map((entry) =>
              complete(entry, entry.entryId === row.entry.entryId ? catalog.snapshot : undefined),
            ),
          );
        },
      };
    },
    async remove(row) {
      const { entryId } = row.entry;
      const tombstone = await mutateEntry(
        { kind: PendingChangeKind.Delete, entryId },
        row.version,
        (expectedVersion) =>
          ownerRequest<CompactServerEntry>(
            ownerId,
            `/entries/${entryId}`,
            { expectedVersion },
            'DELETE',
          ),
      );

      return { entry: tombstone, version: tombstone.serverVersion };
    },
    async restore(tombstone) {
      const { entryId } = tombstone.entry;
      const entry = { ...tombstone.entry, serverVersion: tombstone.version, deleted: false };
      await mutateEntry(
        { kind: PendingChangeKind.Restore, entryId, entry },
        tombstone.version,
        (expectedVersion) =>
          ownerRequest<CompactServerEntry>(ownerId, `/entries/${entryId}/restore`, {
            expectedVersion,
          }),
      );
    },
    refresh,
    optimistic: true,
    importer: {
      async previewImport(text) {
        const preview = await ownerRequest<LibraryImportPreview>(ownerId, '/import/preview', {
          csv: text,
        });

        return {
          issues: preview.issues,
          rows: preview.rows,
          confirm: async (lines) => {
            const summary = await mutate(() =>
              ownerRequest<LibraryImportSummary>(ownerId, '/import', {
                csv: text,
                lines,
                confirmationToken: preview.confirmationToken,
              }),
            );
            await refresh();

            return summary;
          },
        };
      },
    },
    backup: {
      exportBackup: () => ownerRequest<Backup>(ownerId, '/backup', undefined, 'GET'),
      async previewRestore(text) {
        const preview = await ownerRequest<BackupPreview>(ownerId, '/backup/preview', text);

        return {
          comparison: preview.comparison,
          confirm: async (confirmEmpty) => {
            // The preview accepted this exact text as JSON, so it can be embedded unchanged.
            const body = `{"backup":${text},"confirmationToken":${JSON.stringify(
              preview.confirmationToken,
            )},"confirmEmpty":${confirmEmpty}}`;
            const snapshot = await mutate(() =>
              ownerRequest<OwnerSnapshot>(ownerId, '/backup/restore', body),
            );

            // The response is the complete restored library, so it replaces the cache.
            if (queryClient.getQueryData<AccountInfo | null>(['account'])?.ownerId === ownerId) {
              await queryClient.cancelQueries({ queryKey: ['library', ownerId], exact: true });
              queryClient.setQueryData<OwnerSnapshot>(['library', ownerId], snapshot);
            }
          },
        };
      },
    },
  };
}
