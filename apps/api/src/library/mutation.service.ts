import {
  ApiErrorCode,
  associateCatalog,
  CatalogAssociationConflictError,
  mergeCatalogSnapshots,
  type CatalogAssociationRequest,
  type CatalogRecord,
  ConflictReason,
  emptySnapshot,
  type ReplicationRow,
  type Conflict,
  type ReplicationPull,
  type ReplicationPullResponse,
  type EntryPatch,
  type FieldPath,
  type ServerEntry,
  type CompactServerEntry,
  compactEntry,
  type Snapshot,
  type Category,
  type OwnerSnapshot,
  type MergeEntriesRequest,
  type LibraryMutationPreview,
  type Backup,
  type BackupEntry,
  type BackupPreview,
  type CatalogMatchTarget,
  backupChanges,
  compareBackup,
  toBackup,
  importedEntry,
  LibraryImportOutcome,
  parseLibraryImport,
  planLibraryImport,
  type LibraryImportPreview,
  type LibraryImportSummary,
} from '@filecab/contracts';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ApiException } from '../http/api-error';
import type { PrismaClient, Prisma } from '../generated/prisma/client';

import { MutationError, patchDocument, validateEntry, proposeMerge } from './proposals';
import { canonical, LibraryPreviewSigner } from './preview';
import { backupIssues } from './backup-validation';
import { readEntries, readEntry, storedDocument } from './entry-storage';
import { clearConflictingMarkDecisions } from '../mark-decisions/mark-decision-conflicts';

export { MutationError } from './proposals';

/** Carries a new entry without accepting client ownership or server timestamps. */
export interface CreateEntry {
  entryId: string;
  category: Category;
  catalogId: string | null;
  snapshot: Snapshot;
  fields: EntryPatch;
}

/** Gives a complete restore more time than an ordinary single-entry write. */
const RESTORE_TRANSACTION = { maxWait: 10_000, timeout: 120_000 };

/** Binds an import confirmation to the file content and the library revision. */
function importInput(csv: string, revision: string): { digest: string; revision: string } {
  return { digest: createHash('sha256').update(csv).digest('hex'), revision };
}

/** Limits the number of validation issues in one response. */
const MAX_BACKUP_ISSUES = 1000;

/** Binds a restore confirmation to the backup content and the library revision. */
function backupInput(backup: Backup, revision: string): { digest: string; revision: string } {
  return { digest: createHash('sha256').update(canonical(backup)).digest('hex'), revision };
}

/** Builds a server document from a backup entry. The caller supplies the snapshot. */
function restoredEntry(entry: BackupEntry, entryId: string, snapshot: Snapshot): ServerEntry {
  return {
    schemaVersion: 1,
    entryId,
    catalogId: entry.catalogId,
    category: entry.category,
    userTitle: entry.userTitle,
    status: entry.status,
    rating: entry.rating,
    progress: entry.progress,
    comment: entry.comment,
    sources: entry.sources.map((source) => ({
      originalUrl: source.originalUrl,
      normalizedUrl: source.normalizedUrl,
      policyVersion: source.policyVersion,
    })),
    snapshot,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    serverVersion: '0',
    deleted: false,
  };
}

/** Serializes every mutation for one owner until its documents and change feed commit. */
export class LibraryMutationService {
  constructor(
    private readonly database: PrismaClient,
    private readonly previews?: LibraryPreviewSigner,
  ) {}

  private async transaction<T>(
    ownerId: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
    options?: { maxWait: number; timeout: number },
  ): Promise<T> {
    try {
      return await this.database.$transaction(async (tx) => {
        const libraries = await tx.$queryRaw<
          Array<{ ownerId: string }>
        >`SELECT "ownerId" FROM "UserLibrary" WHERE "ownerId" = ${ownerId}::uuid FOR UPDATE`;

        if (!libraries.length) throw new MutationError(ApiErrorCode.NotFound);

        return action(tx);
      }, options);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
        throw new MutationError(ApiErrorCode.Conflict);

      throw error;
    }
  }

  /**
   * Runs feature owner data writes under the same owner lock as library writes, so the feature
   * rules of specs/library-api.md#feature-routes-and-owner-data see committed library state.
   */
  async ownerTransaction<T>(
    ownerId: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.transaction(ownerId, action);
  }

  private async load(
    tx: Prisma.TransactionClient,
    ownerId: string,
    entryId: string,
    expectedVersion: string,
  ): Promise<ServerEntry> {
    const row = await tx.libraryEntry.findFirst({ where: { id: entryId, ownerId } });

    if (!row) throw new MutationError(ApiErrorCode.NotFound);

    const entry = await readEntry(tx, row.document);

    if (entry.serverVersion !== expectedVersion) throw new MutationError(ApiErrorCode.Conflict);

    return entry;
  }

  private async publish(
    tx: Prisma.TransactionClient,
    ownerId: string,
    document: ServerEntry,
    creating = false,
  ): Promise<ServerEntry> {
    const library = await tx.userLibrary.update({
      where: { ownerId },
      data: { revision: { increment: 1 } },
    });
    const entry = { ...document, serverVersion: library.revision.toString() };

    const stored = storedDocument(entry);
    const data = { catalogId: entry.catalogId, deleted: entry.deleted, document: stored };

    if (creating) {
      await tx.libraryEntry.create({ data: { ...data, id: entry.entryId, ownerId } });
    } else {
      await tx.libraryEntry.update({ where: { id: entry.entryId, ownerId }, data });
    }

    // A catalog refresh compares this hash with the catalog snapshot. See specs/catalog-spec.md.
    await tx.$executeRaw`
      UPDATE "LibraryEntry" e
      SET "catalogSnapshotHash" =
        (SELECT md5(c."snapshot"::text) FROM "CatalogItem" c WHERE c."id" = e."catalogId")
      WHERE e."id" = ${entry.entryId}::uuid`;
    await tx.entryChange.create({
      data: { ownerId, revision: library.revision, entryId: entry.entryId, document: stored },
    });

    // Disjoint rule of specs/quick-marking.md#private-outcomes-and-local-state.
    if (!entry.deleted && entry.catalogId)
      await clearConflictingMarkDecisions(tx, ownerId, entry.catalogId);

    return entry;
  }

  /** Reads a commit-consistent ordered feed and refuses checkpoints across missing history. */
  async pull(ownerId: string, input: ReplicationPull): Promise<ReplicationPullResponse> {
    const cursor = BigInt(input.checkpoint?.cursor ?? '0');

    if (cursor > 9223372036854775807n) throw new MutationError(ApiErrorCode.ValidationError);

    return this.database.$transaction(
      async (tx) => {
        const library = await tx.userLibrary.findUnique({ where: { ownerId } });

        if (!library) throw new MutationError(ApiErrorCode.NotFound);

        if (cursor > library.revision)
          throw new ApiException(
            409,
            ApiErrorCode.SyncResetRequired,
            'Replication checkpoint requires reset',
          );

        const changes = await tx.entryChange.findMany({
          where: { ownerId, revision: { gt: cursor } },
          orderBy: { revision: 'asc' },
          take: input.limit,
        });
        let consumed = cursor;
        const documents = new Map<string, unknown>();
        for (const change of changes) {
          if (change.revision !== consumed + 1n)
            throw new ApiException(
              409,
              ApiErrorCode.SyncResetRequired,
              'Replication history requires reset',
            );

          consumed = change.revision;
          documents.delete(change.entryId);
          documents.set(change.entryId, change.document);
        }

        if (consumed < library.revision && changes.length < input.limit)
          throw new ApiException(
            409,
            ApiErrorCode.SyncResetRequired,
            'Replication history requires reset',
          );

        return {
          schemaVersion: 1,
          // The current catalog snapshot, from the same RepeatableRead snapshot.
          documents: await readEntries(tx, [...documents.values()]),
          checkpoint: {
            cursor: consumed.toString(),
            entryId: changes.at(-1)?.entryId ?? input.checkpoint?.entryId ?? null,
          },
          hasMore: consumed < library.revision,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  /** Applies one replicated state through the same lock, claims and publication as manual writes. */
  async pushRow(ownerId: string, row: ReplicationRow): Promise<Conflict | null> {
    const { proposed, assumedMaster } = row;

    if (
      assumedMaster &&
      (assumedMaster.entryId !== proposed.entryId || !assumedMaster.serverVersion)
    )
      throw new MutationError(ApiErrorCode.ValidationError, {
        path: ['assumedMaster'],
        message: 'The saved server version does not match this entry.',
      });

    try {
      return await this.transaction(ownerId, async (tx) => {
        const stored = await tx.libraryEntry.findUnique({ where: { id: proposed.entryId } });
        const current = stored?.ownerId === ownerId ? await readEntry(tx, stored.document) : null;

        if (stored && !current)
          return {
            entryId: proposed.entryId,
            reason: ConflictReason.Identity,
            serverDocument: null,
          };

        const fields: EntryPatch = {
          category: proposed.category,
          userTitle: proposed.userTitle,
          status: proposed.status,
          rating: proposed.rating,
          progress: proposed.progress,
          comment: proposed.comment,
          sourceUrls: proposed.sources.map((source) => source.originalUrl),
        };
        const normalized = patchDocument(
          current ?? {
            ...proposed,
            snapshot: emptySnapshot(),
            serverVersion: '0',
          },
          fields,
        );

        if (
          !isDeepStrictEqual(
            normalized.sources,
            proposed.sources.map((source) => ({
              originalUrl: source.originalUrl,
              normalizedUrl: source.normalizedUrl,
              policyVersion: source.policyVersion,
            })),
          )
        )
          throw new MutationError(ApiErrorCode.ValidationError, {
            path: ['proposed', 'sources'],
            message: 'The source links do not match the server URL format.',
          });

        // An acknowledged write may have lost its response. Compare mutable state before
        // rejecting its now-stale assumption, excluding server-owned timestamps and version.
        const same =
          current &&
          isDeepStrictEqual(
            {
              ...normalized,
              catalogId: proposed.catalogId,
              // The server owns the snapshot of a linked entry, so a compact proposal omits it.
              snapshot:
                proposed.catalogId === null && proposed.snapshot
                  ? proposed.snapshot
                  : current.snapshot,
              deleted: proposed.deleted,
            },
            current,
          );

        if (same) return null;

        if ((current?.serverVersion ?? null) !== (assumedMaster?.serverVersion ?? null))
          return {
            entryId: proposed.entryId,
            reason: ConflictReason.Version,
            serverDocument: current ? compactEntry(current) : null,
          };

        if (
          current &&
          ((current.catalogId !== null && current.catalogId !== proposed.catalogId) ||
            current.createdAt !== proposed.createdAt)
        )
          throw new MutationError(ApiErrorCode.ValidationError, {
            path: ['proposed', 'catalogId'],
            message: 'The catalog identity or creation time cannot change.',
          });

        await this.checkCatalog(tx, proposed.catalogId, proposed.category, ['proposed']);
        const catalog = proposed.catalogId
          ? await tx.catalogItem.findUnique({ where: { id: proposed.catalogId } })
          : null;
        const snapshot =
          current && current.catalogId === proposed.catalogId
            ? current.snapshot
            : mergeCatalogSnapshots(
                current?.snapshot ?? emptySnapshot(),
                (catalog?.snapshot as unknown as Snapshot | undefined) ?? emptySnapshot(),
              );
        // Snapshots are server-owned. Store the authoritative copy instead of rejecting a
        // stale client copy: a rejection cannot be resolved by keeping the device edit, and
        // the client receives the stored snapshot on its next pull.
        const now = new Date(
          Math.max(Date.now(), Date.parse(current?.updatedAt ?? '1970-01-01')),
        ).toISOString();
        const document: ServerEntry = {
          ...normalized,
          catalogId: proposed.catalogId,
          snapshot,
          deleted: proposed.deleted,
          createdAt: current?.createdAt ?? now,
          updatedAt: now,
        };

        validateEntry(document, ['proposed']);
        await this.publish(tx, ownerId, document, !current);

        return null;
      });
    } catch (error) {
      if (!(error instanceof MutationError) || error.code !== ApiErrorCode.Conflict) throw error;

      const current = await this.database.libraryEntry.findFirst({
        where: { ownerId, id: proposed.entryId },
      });

      return {
        entryId: proposed.entryId,
        reason: proposed.catalogId ? ConflictReason.Identity : ConflictReason.Source,
        serverDocument: current ? (current.document as unknown as CompactServerEntry) : null,
      };
    }
  }

  async create(ownerId: string, input: CreateEntry): Promise<ServerEntry> {
    return this.transaction(ownerId, async (tx) => {
      if (await tx.libraryEntry.findUnique({ where: { id: input.entryId } }))
        throw new MutationError(ApiErrorCode.Conflict);

      await this.checkCatalog(tx, input.catalogId, input.category);
      const now = new Date().toISOString();
      const entry = patchDocument(
        {
          schemaVersion: 1,
          entryId: input.entryId,
          catalogId: input.catalogId,
          category: input.category,
          snapshot: input.snapshot,
          userTitle: '',
          status: null,
          rating: 0,
          progress: 0,
          comment: '',
          sources: [],
          createdAt: now,
          updatedAt: now,
          serverVersion: '0',
          deleted: false,
        },
        input.fields,
      );
      await this.checkCatalog(tx, entry.catalogId, entry.category);
      validateEntry(entry);

      return this.publish(tx, ownerId, entry, true);
    });
  }

  private async checkCatalog(
    tx: Prisma.TransactionClient,
    catalogId: string | null,
    category: string,
    path: FieldPath = [],
  ): Promise<void> {
    if (catalogId === null) return;

    const catalog = await tx.catalogItem.findUnique({ where: { id: catalogId } });

    if (!catalog || catalog.category !== category)
      throw new MutationError(ApiErrorCode.ValidationError, {
        path: [...path, 'catalogId'],
        message: 'The catalog item is missing or belongs to another category.',
      });
  }

  async update(
    ownerId: string,
    entryId: string,
    expectedVersion: string,
    patch: EntryPatch,
  ): Promise<ServerEntry> {
    return this.transaction(ownerId, async (tx) => {
      const before = await this.load(tx, ownerId, entryId, expectedVersion);

      if (before.deleted) throw new MutationError(ApiErrorCode.Conflict);

      const after = patchDocument(before, patch);

      await this.checkCatalog(tx, after.catalogId, after.category);
      validateEntry(after);

      if (
        before.category === after.category &&
        before.userTitle === after.userTitle &&
        before.status === after.status &&
        before.rating === after.rating &&
        before.progress === after.progress &&
        before.comment === after.comment &&
        JSON.stringify(
          before.sources.map((source) => [
            source.originalUrl,
            source.normalizedUrl,
            source.policyVersion,
          ]),
        ) ===
          JSON.stringify(
            after.sources.map((source) => [
              source.originalUrl,
              source.normalizedUrl,
              source.policyVersion,
            ]),
          )
      )
        return before;

      return this.publish(tx, ownerId, {
        ...after,
        updatedAt: new Date(Math.max(Date.now(), Date.parse(before.updatedAt))).toISOString(),
      });
    });
  }

  async setDeleted(
    ownerId: string,
    entryId: string,
    expectedVersion: string,
    deleted: boolean,
  ): Promise<ServerEntry> {
    return this.transaction(ownerId, async (tx) => {
      const before = await this.load(tx, ownerId, entryId, expectedVersion);

      if (before.deleted === deleted) return before;

      return this.publish(tx, ownerId, {
        ...before,
        deleted,
        updatedAt: new Date(Math.max(Date.now(), Date.parse(before.updatedAt))).toISOString(),
      });
    });
  }

  async snapshot(ownerId: string): Promise<OwnerSnapshot> {
    return this.database.$transaction(
      async (tx) => {
        const library = await tx.userLibrary.findUnique({ where: { ownerId } });

        if (!library) throw new MutationError(ApiErrorCode.NotFound);

        const rows = await tx.libraryEntry.findMany({
          where: { ownerId, deleted: false },
          orderBy: { id: 'asc' },
        });

        return {
          schemaVersion: 1,
          revision: library.revision.toString(),
          entries: await readEntries(
            tx,
            rows.map((row) => row.document),
          ),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  /**
   * Publishes the active entries of a catalog item whose stored catalog hash differs from the
   * hash of the catalog snapshot, so devices pull the new snapshot. This is a metadata refresh,
   * not a user edit: a published entry gets a new version and a change record, and keeps its
   * `updatedAt`. Returns how many entries were published.
   */
  async refreshCatalogEntries(catalogId: string): Promise<number> {
    const rows = await this.database.$queryRaw<Array<{ id: string; ownerId: string }>>`
      SELECT e."id", e."ownerId"
      FROM "LibraryEntry" e
      JOIN "CatalogItem" c ON c."id" = e."catalogId"
      WHERE e."catalogId" = ${catalogId}::uuid
        AND NOT e."deleted"
        AND e."catalogSnapshotHash" IS DISTINCT FROM md5(c."snapshot"::text)`;
    let changed = 0;

    for (const row of rows) {
      const refreshed = await this.transaction(row.ownerId, async (tx) => {
        const current = await tx.libraryEntry.findFirst({
          where: { id: row.id, ownerId: row.ownerId, catalogId, deleted: false },
        });

        if (!current) return false;

        await this.publish(tx, row.ownerId, await readEntry(tx, current.document));

        return true;
      });

      if (refreshed) changed += 1;
    }

    return changed;
  }

  async get(ownerId: string, entryId: string): Promise<ServerEntry> {
    const entry = await this.database.libraryEntry.findFirst({
      where: { id: entryId, ownerId, deleted: false },
    });

    if (!entry) throw new MutationError(ApiErrorCode.NotFound);

    return readEntry(this.database, entry.document);
  }

  async previewMerge(ownerId: string, input: MergeEntriesRequest): Promise<LibraryMutationPreview> {
    return this.transaction(ownerId, async (tx) => {
      const survivor = await this.load(tx, ownerId, input.survivorId, input.survivorVersion);
      const removed = await this.load(tx, ownerId, input.removedId, input.removedVersion);
      const proposed = proposeMerge(survivor, removed, input.fields);
      await this.checkCatalog(tx, proposed[0].catalogId, proposed[0].category);

      if (!this.previews) throw new MutationError(ApiErrorCode.Conflict);

      return this.previews.create(ownerId, 'merge', input, [survivor, removed], proposed);
    });
  }

  /** Previews or commits an association using canonical metadata and owner-locked versions. */
  async associate(
    ownerId: string,
    input: CatalogAssociationRequest,
    previewToken?: string,
  ): Promise<LibraryMutationPreview | ServerEntry[]> {
    return this.transaction(ownerId, async (tx) => {
      if (!this.previews || Boolean(input.mergeEntryId) !== Boolean(input.mergeExpectedVersion))
        throw new MutationError(ApiErrorCode.Conflict);

      const current = await this.load(tx, ownerId, input.entryId, input.expectedVersion);
      const other = input.mergeEntryId
        ? await this.load(tx, ownerId, input.mergeEntryId, input.mergeExpectedVersion!)
        : undefined;
      const catalog = await tx.catalogItem.findUnique({ where: { id: input.catalogId } });

      if (!catalog) throw new MutationError(ApiErrorCode.NotFound);

      const claimed = await tx.libraryEntry.findFirst({
        where: { ownerId, catalogId: input.catalogId, deleted: false, id: { not: input.entryId } },
      });

      if (claimed && claimed.id !== input.mergeEntryId)
        throw new MutationError(ApiErrorCode.Conflict);

      let proposed;
      try {
        proposed = associateCatalog(
          current,
          {
            schemaVersion: 1,
            catalogId: catalog.id,
            category: catalog.category,
            granularity: catalog.granularity,
            snapshot: catalog.snapshot,
          } as unknown as CatalogRecord,
          other,
          input.fields,
        ) as ServerEntry[];
      } catch (error) {
        if (error instanceof CatalogAssociationConflictError)
          throw new MutationError(ApiErrorCode.Conflict);

        throw error;
      }
      proposed.forEach((entry) => validateEntry(entry));
      const before = [current, ...(other ? [other] : [])];

      if (previewToken === undefined)
        return this.previews.create(
          ownerId,
          'catalog-association',
          { input, catalog: catalog.snapshot },
          before,
          proposed,
        );

      this.previews.verify(
        previewToken,
        ownerId,
        'catalog-association',
        { input, catalog: catalog.snapshot },
        before,
      );

      if (!other && isDeepStrictEqual(current, proposed[0])) return [current];

      const updatedAt = new Date(
        Math.max(Date.now(), ...before.map((entry) => Date.parse(entry.updatedAt))),
      ).toISOString();
      const tombstone = proposed[1]
        ? await this.publish(tx, ownerId, { ...proposed[1], updatedAt })
        : undefined;
      const survivor = await this.publish(tx, ownerId, { ...proposed[0], updatedAt });

      return [survivor, ...(tombstone ? [tombstone] : [])];
    });
  }

  async merge(
    ownerId: string,
    survivorId: string,
    survivorVersion: string,
    removedId: string,
    removedVersion: string,
    fields: EntryPatch,
    previewToken?: string,
  ): Promise<ServerEntry[]> {
    return this.transaction(ownerId, async (tx) => {
      const survivor = await this.load(tx, ownerId, survivorId, survivorVersion);
      const removed = await this.load(tx, ownerId, removedId, removedVersion);
      const [merged, removedEntry] = proposeMerge(survivor, removed, fields);
      await this.checkCatalog(tx, merged.catalogId, merged.category);

      if (previewToken !== undefined) {
        if (!this.previews) throw new MutationError(ApiErrorCode.Conflict);

        this.previews.verify(
          previewToken,
          ownerId,
          'merge',
          { survivorId, survivorVersion, removedId, removedVersion, fields },
          [survivor, removed],
        );
      }

      const updatedAt = new Date(
        Math.max(Date.now(), Date.parse(survivor.updatedAt), Date.parse(removed.updatedAt)),
      ).toISOString();
      const tombstone = await this.publish(tx, ownerId, { ...removedEntry, updatedAt });
      const saved = await this.publish(tx, ownerId, { ...merged, updatedAt });

      return [saved, tombstone];
    });
  }

  /** Exports the active owner library in the current backup format. */
  async exportBackup(ownerId: string): Promise<Backup> {
    return toBackup((await this.snapshot(ownerId)).entries);
  }

  /** Rejects file, catalog and identity errors of a backup with entry-indexed issues. */
  private async checkBackup(
    tx: Prisma.TransactionClient,
    ownerId: string,
    backup: Backup,
  ): Promise<void> {
    const issues = backupIssues(backup);
    const catalogIds = [
      ...new Set(backup.entries.flatMap((entry) => (entry.catalogId ? [entry.catalogId] : []))),
    ];
    const catalogs = new Map(
      (
        await tx.catalogItem.findMany({
          where: { id: { in: catalogIds } },
          select: { id: true, category: true },
        })
      ).map((catalog) => [catalog.id, catalog.category]),
    );
    const foreign = new Set(
      (
        await tx.libraryEntry.findMany({
          where: {
            id: { in: backup.entries.map((entry) => entry.entryId) },
            ownerId: { not: ownerId },
          },
          select: { id: true },
        })
      ).map((row) => row.id),
    );

    backup.entries.forEach((entry, index) => {
      if (entry.catalogId && catalogs.get(entry.catalogId.toLowerCase()) !== entry.category)
        issues.push({
          path: ['entries', index, 'catalogId'],
          message: 'The catalog item is missing or belongs to another category.',
        });

      if (foreign.has(entry.entryId.toLowerCase()))
        issues.push({
          path: ['entries', index, 'entryId'],
          message: 'The entry ID is not available.',
        });
    });

    if (issues.length)
      throw new ApiException(
        400,
        ApiErrorCode.ValidationError,
        'Backup validation failed',
        false,
        issues.slice(0, MAX_BACKUP_ISSUES),
      );
  }

  /** Validates a backup and signs a confirmation bound to the owner, digest and revision. */
  async previewBackup(ownerId: string, backup: Backup): Promise<BackupPreview> {
    const previews = this.previews;

    if (!previews) throw new MutationError(ApiErrorCode.Conflict);

    return this.database.$transaction(
      async (tx) => {
        const library = await tx.userLibrary.findUnique({ where: { ownerId } });

        if (!library) throw new MutationError(ApiErrorCode.NotFound);

        await this.checkBackup(tx, ownerId, backup);
        const rows = await tx.libraryEntry.findMany({ where: { ownerId, deleted: false } });
        const revision = library.revision.toString();
        const { token, expiresAt } = previews.sign(
          ownerId,
          'backup-restore',
          backupInput(backup, revision),
        );

        return {
          schemaVersion: 1,
          confirmationToken: token,
          expiresAt,
          revision,
          comparison: compareBackup(
            await readEntries(
              tx,
              rows.map((row) => row.document),
            ),
            backup,
          ),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  /**
   * Replaces the active library in one transaction. Removed entries become tombstones first,
   * then added and updated entries are published. Unchanged entries keep their versions.
   */
  async restoreBackup(
    ownerId: string,
    backup: Backup,
    confirmationToken: string,
    confirmEmpty = false,
  ): Promise<OwnerSnapshot> {
    const previews = this.previews;

    if (!previews) throw new MutationError(ApiErrorCode.Conflict);

    if (!backup.entries.length && !confirmEmpty)
      throw new MutationError(ApiErrorCode.ValidationError, {
        path: ['confirmEmpty'],
        message: 'An empty backup needs a separate confirmation.',
      });

    await this.transaction(
      ownerId,
      async (tx) => {
        const library = await tx.userLibrary.findUniqueOrThrow({ where: { ownerId } });
        previews.verify(
          confirmationToken,
          ownerId,
          'backup-restore',
          backupInput(backup, library.revision.toString()),
          [],
        );
        await this.checkBackup(tx, ownerId, backup);

        const current = new Map(
          (
            await readEntries(
              tx,
              (await tx.libraryEntry.findMany({ where: { ownerId } })).map((row) => row.document),
            )
          ).map((entry) => [entry.entryId, entry]),
        );
        const incoming = new Set(backup.entries.map((entry) => entry.entryId.toLowerCase()));
        const removed = [...current.entries()].filter(
          ([id, entry]) => !entry.deleted && !incoming.has(id),
        );
        const changed = backup.entries.filter((entry) =>
          backupChanges(current.get(entry.entryId.toLowerCase()), entry),
        );
        const released = [
          ...removed.map(([id]) => id),
          ...changed.flatMap((entry) => {
            const id = entry.entryId.toLowerCase();

            return current.has(id) ? [id] : [];
          }),
        ];

        // Release catalog claims first, so entries can exchange them in any order.
        await tx.libraryEntry.updateMany({
          where: { ownerId, id: { in: released } },
          data: { deleted: true },
        });

        const catalogs = new Map(
          (
            await tx.catalogItem.findMany({
              where: {
                id: {
                  in: changed.flatMap((entry) => (entry.catalogId ? [entry.catalogId] : [])),
                },
              },
            })
          ).map((catalog) => [catalog.id, catalog.snapshot as unknown as Snapshot]),
        );
        const now = Date.now();

        for (const [, entry] of removed)
          await this.publish(tx, ownerId, {
            ...entry,
            deleted: true,
            updatedAt: new Date(Math.max(now, Date.parse(entry.updatedAt))).toISOString(),
          });

        for (const entry of changed) {
          const before = current.get(entry.entryId.toLowerCase());
          let snapshot = emptySnapshot();

          if (entry.catalogId && before?.catalogId === entry.catalogId) snapshot = before.snapshot;
          else if (entry.catalogId)
            snapshot = mergeCatalogSnapshots(
              emptySnapshot(),
              catalogs.get(entry.catalogId.toLowerCase()) ?? emptySnapshot(),
            );

          await this.publish(
            tx,
            ownerId,
            restoredEntry(entry, before?.entryId ?? entry.entryId, snapshot),
            !before,
          );
        }
      },
      RESTORE_TRANSACTION,
    );

    return this.snapshot(ownerId);
  }

  /**
   * Validates a CSV import file and plans each row against the active library. A valid file
   * gets a confirmation bound to the owner, the file digest and the library revision. The
   * import sends no catalog provider requests.
   */
  async previewImport(ownerId: string, csv: string): Promise<LibraryImportPreview> {
    const previews = this.previews;

    if (!previews) throw new MutationError(ApiErrorCode.Conflict);

    const parsed = parseLibraryImport(csv);

    if (parsed.issues.length)
      return {
        schemaVersion: 1,
        issues: parsed.issues,
        rows: [],
        confirmationToken: null,
        expiresAt: null,
      };

    return this.database.$transaction(
      async (tx) => {
        const library = await tx.userLibrary.findUnique({ where: { ownerId } });

        if (!library) throw new MutationError(ApiErrorCode.NotFound);

        const rows = await tx.libraryEntry.findMany({ where: { ownerId, deleted: false } });
        const { token, expiresAt } = previews.sign(
          ownerId,
          'library-import',
          importInput(csv, library.revision.toString()),
        );

        return {
          schemaVersion: 1,
          issues: [],
          rows: planLibraryImport(
            parsed.rows,
            await readEntries(
              tx,
              rows.map((row) => row.document),
            ),
          ),
          confirmationToken: token,
          expiresAt,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  /**
   * Adds the selected rows of a previewed file in one transaction. Each entry gets its own
   * version and change record. A changed library or file returns a conflict without changes.
   * Skipped rows are never added, and existing entries never change.
   */
  async importLibrary(
    ownerId: string,
    csv: string,
    lines: number[],
    confirmationToken: string,
  ): Promise<LibraryImportSummary> {
    const previews = this.previews;

    if (!previews) throw new MutationError(ApiErrorCode.Conflict);

    const parsed = parseLibraryImport(csv);

    if (parsed.issues.length) throw new MutationError(ApiErrorCode.Conflict);

    const selected = new Set(lines);
    const added: CatalogMatchTarget[] = [];

    await this.transaction(
      ownerId,
      async (tx) => {
        const library = await tx.userLibrary.findUniqueOrThrow({ where: { ownerId } });
        previews.verify(
          confirmationToken,
          ownerId,
          'library-import',
          importInput(csv, library.revision.toString()),
          [],
        );
        const current = await tx.libraryEntry.findMany({ where: { ownerId, deleted: false } });
        const plan = planLibraryImport(
          parsed.rows,
          await readEntries(
            tx,
            current.map((row) => row.document),
          ),
        );
        const now = new Date().toISOString();

        for (const row of plan) {
          if (row.outcome === LibraryImportOutcome.Skip || !selected.has(row.line)) continue;

          const entry = { ...importedEntry(row, randomUUID(), now), serverVersion: '0' };
          validateEntry(entry);
          await this.publish(tx, ownerId, entry, true);
          added.push({ entryId: entry.entryId, category: entry.category });
        }
      },
      RESTORE_TRANSACTION,
    );

    return {
      schemaVersion: 1,
      added: added.length,
      skipped: parsed.rows.length - added.length,
      entries: added,
    };
  }
}
