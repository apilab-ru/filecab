import * as Sentry from '@sentry/nestjs';
import { randomUUID } from 'node:crypto';
import type { Dirent } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Prisma, PrismaClient } from '../generated/prisma/client';
import {
  CatalogPosterOrigin,
  CatalogPosterState,
  type PosterImage,
  type PosterStoreSize,
} from './models/catalog-poster';
import { catalogIdOfFile, isCatalogId } from './poster-id';
import { POSTER_CONTENT_TYPES } from './poster-source';

/** The worker can fill at most this share of the cap. The rest stays for resolve requests. */
const WORKER_SHARE = 0.8;

/** The eviction and the cleanup read this many rows at a time. */
const BATCH = 200;

/** A live instance finishes a temporary file in seconds. An older one is from a stopped process. */
const TEMPORARY_FILE_LIFE_MS = 60 * 60 * 1000;

/** The last access time changes at most once an hour. */
const ACCESS_INTERVAL_MS = 60 * 60 * 1000;

/** A store transaction can wait for other instances. */
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

/** A directory of the store: the first 2 characters of the catalog IDs in it. */
const SHARD_NAME = /^[0-9a-f]{2}$/;

/** A temporary file of the store: the catalog ID, a random UUID and `.tmp`. */
const TEMPORARY_NAME = /^([0-9a-f-]{36})\.([0-9a-f-]{36})\.tmp$/;

/** The results of a file write. */
export enum PosterSaveResult {
  Saved = 'saved',
  /** Another instance took the expired claim, or the worker deleted the row. */
  Lost = 'lost',
  /** The file does not fit. */
  Full = 'full',
}

/** Rolls the write back when the file does not fit. */
class StoreFullError extends Error {}

/** Tells whether a file system error means that the path does not exist. */
function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

/** Tells whether a directory entry is a temporary file that the store itself named. */
function isTemporaryFile(entry: Dirent, shard: string): boolean {
  const [, catalogId = '', suffix = ''] = TEMPORARY_NAME.exec(entry.name) ?? [];

  return (
    entry.isFile() && isCatalogId(catalogId) && isCatalogId(suffix) && catalogId.startsWith(shard)
  );
}

/**
 * Keeps poster files on disk and their rows in `CatalogPoster`. All API instances use the same
 * directory. Each change of a final file holds the store lock, so the cap and the cleanup see a
 * consistent state.
 */
export class PosterStore {
  /** Store transactions of this process run one after the other, so they use one connection. */
  private last: Promise<unknown> = Promise.resolve();
  private stopped = false;

  constructor(
    private readonly database: PrismaClient,
    private readonly directory: string,
    private readonly maxBytes: number,
  ) {}

  /** Tells whether the file of a catalog item is on disk. */
  async has(catalogId: string): Promise<boolean> {
    try {
      return (await stat(this.path(catalogId))).isFile();
    } catch (error) {
      if (isMissing(error)) return false;

      throw error;
    }
  }

  /** Reads a stored poster and records the access. Returns null when the store has no file. */
  async read(catalogId: string): Promise<PosterImage | null> {
    // The database compares its own times. Prisma dates are wrong in a session that is not in UTC.
    const [row] = await this.database.$queryRaw<Array<{ contentType: string; accessDue: boolean }>>`
      SELECT "contentType",
        "lastAccessedAt" < clock_timestamp() - ${ACCESS_INTERVAL_MS} * interval '1 millisecond'
          AS "accessDue"
      FROM "CatalogPoster"
      WHERE "catalogId" = ${catalogId}::uuid AND "state" = ${CatalogPosterState.Stored}`;

    if (!row || !POSTER_CONTENT_TYPES.has(row.contentType)) return null;

    let bytes: Uint8Array;

    try {
      bytes = await readFile(this.path(catalogId));
    } catch (error) {
      if (isMissing(error)) return null;

      throw error;
    }

    if (row.accessDue)
      await this.database.$executeRaw`
        UPDATE "CatalogPoster" SET "lastAccessedAt" = clock_timestamp()
        WHERE "catalogId" = ${catalogId}::uuid`;

    return { bytes, contentType: row.contentType };
  }

  /** Reads the store size. */
  async size(): Promise<PosterStoreSize> {
    return {
      usedBytes: await this.usedBytes(this.database),
      maxBytes: this.maxBytes,
      workerMaxBytes: Math.floor(this.maxBytes * WORKER_SHARE),
    };
  }

  /**
   * Stores a downloaded file for the owner of a claim. A resolve request deletes unpinned files
   * to make space. The worker deletes nothing and stops at its share, but it can replace an old
   * file up to the cap, because a replacement needs almost no more space.
   */
  async save(
    catalogId: string,
    token: string,
    origin: CatalogPosterOrigin,
    sourceFile: string,
    image: PosterImage,
  ): Promise<PosterSaveResult> {
    const target = this.path(catalogId);
    const temporary = join(this.shardPath(catalogId), `${catalogId}.${randomUUID()}.tmp`);
    await this.createShard(catalogId);

    let evicted: string[] = [];

    try {
      await writeFile(temporary, image.bytes, { flag: 'wx', flush: true });

      const result = await this.locked(async (transaction) => {
        const [claimed] = await transaction.$queryRaw<Array<{ state: string }>>`
          SELECT "state" FROM "CatalogPoster"
          WHERE "catalogId" = ${catalogId}::uuid AND "claimedUntil" = ${token}::timestamptz
          FOR UPDATE`;

        if (!claimed) return PosterSaveResult.Lost;

        const replaces = claimed.state === CatalogPosterState.Stored;
        // The new values become visible only after the rename, with the commit. A replacement is
        // not an access, so it does not change the eviction order.
        await transaction.$executeRaw`
          UPDATE "CatalogPoster" SET
            "state" = ${CatalogPosterState.Stored},
            "claimedUntil" = NULL,
            "byteSize" = ${image.bytes.byteLength},
            "contentType" = ${image.contentType},
            "sourceFile" = ${sourceFile},
            "origin" = ${origin},
            "createdAt" = clock_timestamp(),
            "lastAccessedAt" = CASE
              WHEN ${replaces} THEN "lastAccessedAt" ELSE clock_timestamp()
            END
          WHERE "catalogId" = ${catalogId}::uuid`;

        const used = await this.usedBytes(transaction);

        if (origin === CatalogPosterOrigin.Worker) {
          if (used > this.maxBytes * (replaces ? 1 : WORKER_SHARE)) throw new StoreFullError();
        } else if (used > this.maxBytes) {
          evicted = await this.evict(transaction, catalogId, used - this.maxBytes);
        }

        await rename(temporary, target);

        return PosterSaveResult.Saved;
      });

      await this.deleteEvicted(evicted);

      return result;
    } catch (error) {
      if (error instanceof StoreFullError) return PosterSaveResult.Full;

      throw error;
    } finally {
      await rm(temporary, { force: true });
    }
  }

  /** Deletes the file and the row of a catalog item. A running download of it stores nothing. */
  async remove(catalogId: string): Promise<void> {
    const path = this.path(catalogId);

    await this.locked(async (transaction) => {
      await transaction.catalogPoster.deleteMany({ where: { catalogId } });
      await rm(path, { force: true });
    });
  }

  /**
   * Deletes the remains of stopped processes: expired claims, rows without a file, files without
   * a row and old temporary files. It ignores each file whose name or directory is not from this
   * store, because the setting can point to a wrong directory. It is safe next to live
   * instances: a final file appears only under the store lock and always has a row.
   */
  async cleanUp(): Promise<void> {
    await this.database.$executeRaw`
      DELETE FROM "CatalogPoster"
      WHERE "state" = ${CatalogPosterState.Downloading}
        AND ("claimedUntil" IS NULL OR "claimedUntil" <= clock_timestamp())`;
    await this.locked((transaction) => this.refreshPins(transaction));
    await this.deleteOrphanRows();

    for (const shard of await readdir(this.directory, { withFileTypes: true })) {
      if (this.stopped) return;

      // A symbolic link is not a directory entry here, so the cleanup never leaves the store.
      if (shard.isDirectory() && SHARD_NAME.test(shard.name))
        await this.deleteOrphanFiles(shard.name);
    }
  }

  /** Stops a running cleanup. */
  stop(): void {
    this.stopped = true;
  }

  /** Deletes stored rows whose file is missing. */
  private async deleteOrphanRows(): Promise<void> {
    let after: string | undefined;

    while (!this.stopped) {
      const page: string[] = await this.locked(async (transaction) => {
        const rows = await transaction.catalogPoster.findMany({
          where: {
            state: CatalogPosterState.Stored,
            ...(after ? { catalogId: { gt: after } } : {}),
          },
          select: { catalogId: true },
          orderBy: { catalogId: 'asc' },
          take: BATCH,
        });
        const ids = rows.map((row) => row.catalogId);
        const present = await Promise.all(ids.map((id) => this.has(id)));
        const missing = ids.filter((_, index) => !present[index]);

        if (missing.length)
          await transaction.catalogPoster.deleteMany({ where: { catalogId: { in: missing } } });

        return ids;
      });

      if (page.length < BATCH) return;

      after = page.at(-1);
    }
  }

  /** Deletes the files of one store directory that have no row, and its old temporary files. */
  private async deleteOrphanFiles(shard: string): Promise<void> {
    const files = await readdir(join(this.directory, shard), { withFileTypes: true });
    const ids = files.flatMap((file) => {
      const catalogId = file.isFile() ? catalogIdOfFile(file.name) : null;

      return catalogId?.startsWith(shard) ? [catalogId] : [];
    });

    for (let start = 0; start < ids.length && !this.stopped; start += BATCH) {
      const batch = ids.slice(start, start + BATCH);

      await this.deleteFilesWithoutRow(batch);
    }

    for (const file of files) {
      if (!isTemporaryFile(file, shard)) continue;

      const path = join(this.directory, shard, file.name);
      const details = await stat(path).catch(() => null);

      if (details && Date.now() - details.mtimeMs > TEMPORARY_FILE_LIFE_MS)
        await rm(path, { force: true });
    }
  }

  /** Deletes the files of the given catalog IDs that have no row. */
  private async deleteFilesWithoutRow(catalogIds: string[]): Promise<void> {
    await this.locked(async (transaction) => {
      const rows = await transaction.catalogPoster.findMany({
        where: { catalogId: { in: catalogIds } },
        select: { catalogId: true },
      });
      const known = new Set(rows.map((row) => row.catalogId));

      for (const catalogId of catalogIds)
        if (!known.has(catalogId)) await rm(this.path(catalogId), { force: true });
    });
  }

  /**
   * Deletes evicted files after the commit, so a failed save loses no file. The new file is
   * stored by then, so a failure is only reported. The startup cleanup deletes the remains.
   */
  private async deleteEvicted(catalogIds: string[]): Promise<void> {
    if (!catalogIds.length) return;

    try {
      await this.deleteFilesWithoutRow(catalogIds);
    } catch (error) {
      Sentry.captureException(error);
    }
  }

  /**
   * Deletes the rows of unpinned files, the oldest access first, until `bytes` are free, and
   * returns their catalog IDs. It selects all rows before it deletes one, so a file that cannot
   * fit removes nothing. The caller deletes the files after the commit.
   */
  private async evict(
    transaction: Prisma.TransactionClient,
    incomingId: string,
    bytes: number,
  ): Promise<string[]> {
    const victims =
      (await this.selectVictims(transaction, incomingId, bytes)) ??
      // Old pins can remain after a user deleted an entry. Refresh them and try one more time.
      ((await this.refreshPins(transaction))
        ? await this.selectVictims(transaction, incomingId, bytes)
        : null);

    if (!victims) throw new StoreFullError();

    await transaction.catalogPoster.deleteMany({ where: { catalogId: { in: victims } } });

    return victims;
  }

  /** Selects the files to delete, or returns null when the unpinned files are not sufficient. */
  private async selectVictims(
    transaction: Prisma.TransactionClient,
    incomingId: string,
    bytes: number,
  ): Promise<string[] | null> {
    const victims: string[] = [];
    let missing = bytes;

    while (missing > 0) {
      const rows = await transaction.catalogPoster.findMany({
        where: {
          state: CatalogPosterState.Stored,
          pinned: false,
          catalogId: { notIn: [incomingId, ...victims] },
        },
        select: { catalogId: true, byteSize: true },
        orderBy: [{ lastAccessedAt: 'asc' }, { catalogId: 'asc' }],
        take: BATCH,
      });

      if (!rows.length) return null;

      const linked = await this.pinLinked(
        transaction,
        rows.map((row) => row.catalogId),
      );

      for (const row of rows) {
        if (missing <= 0) break;

        if (linked.has(row.catalogId)) continue;

        victims.push(row.catalogId);
        missing -= row.byteSize;
      }
    }

    return victims;
  }

  /** Pins the files that got a library entry after the download. Returns their catalog IDs. */
  private async pinLinked(
    transaction: Prisma.TransactionClient,
    catalogIds: string[],
  ): Promise<Set<string>> {
    const entries = await transaction.libraryEntry.findMany({
      where: { catalogId: { in: catalogIds }, deleted: false },
      select: { catalogId: true },
      distinct: ['catalogId'],
    });
    const linked = entries.flatMap((entry) => (entry.catalogId ? [entry.catalogId] : []));

    if (linked.length)
      await transaction.catalogPoster.updateMany({
        where: { catalogId: { in: linked } },
        data: { pinned: true },
      });

    return new Set(linked);
  }

  /** Makes `pinned` agree with the library entries. Returns the number of changed rows. */
  private refreshPins(transaction: Prisma.TransactionClient): Promise<number> {
    return transaction.$executeRaw`
      UPDATE "CatalogPoster" AS "poster" SET "pinned" = NOT "poster"."pinned"
      WHERE "poster"."pinned" <> ("poster"."catalogId" IN (
        SELECT "catalogId" FROM "LibraryEntry" WHERE NOT "deleted" AND "catalogId" IS NOT NULL
      ))`;
  }

  /** Sums the stored files. The literal state lets the query use the partial size index. */
  private async usedBytes(database: Prisma.TransactionClient): Promise<number> {
    const [row] = await database.$queryRaw<Array<{ used: number }>>`
      SELECT COALESCE(sum("byteSize"), 0)::float8 AS "used"
      FROM "CatalogPoster" WHERE "state" = 'stored'`;

    return row?.used ?? 0;
  }

  /** Runs a transaction that holds the store lock of all instances. */
  private locked<T>(work: (transaction: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    const result = this.last.then(() =>
      this.database.$transaction(async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(hashtext('catalog-poster-store'))::text`;

        return work(transaction);
      }, TRANSACTION_OPTIONS),
    );
    this.last = result.catch(() => undefined);

    return result;
  }

  /** Creates the directory of a catalog ID. It never creates the store directory itself. */
  private async createShard(catalogId: string): Promise<void> {
    try {
      await mkdir(this.shardPath(catalogId));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }

  /** Returns the directory of a file. It accepts only a canonical catalog ID. */
  private shardPath(catalogId: string): string {
    if (!isCatalogId(catalogId)) throw new Error('Invalid catalog ID');

    return join(this.directory, catalogId.slice(0, 2));
  }

  /** Returns the path of a stored file. */
  private path(catalogId: string): string {
    return join(this.shardPath(catalogId), `${catalogId}.jpg`);
  }
}
