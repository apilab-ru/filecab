import { QuickMarkingJobKind, QuickMarkingJobState, type Snapshot } from '@filecab/contracts';
import { catalogItemData } from '../catalog/catalog-item-data';
import type { Prisma, PrismaClient } from '../generated/prisma/client';
import type { ShikimoriCatalogFields } from './models/shikimori-catalog';

/** The reference source of Shikimori anime IDs. */
export const SHIKIMORI_REFERENCE_SOURCE = 'shikimori';

/** The safe reason of a job that Shikimori stopped with HTTP 403. */
export const SHIKIMORI_CATALOG_DENIED_REASON = 'Shikimori denied access';

/** One `shikimori` reference of a catalog item. */
export interface ShikimoriCatalogReference {
  shikimoriId: string;
  catalogId: string;
}

/**
 * Reads the `shikimori` references and writes the Shikimori fields of their catalog items. It
 * changes only the quick marking fields and a missing year, and never matches by title.
 */
export class ShikimoriCatalogStore {
  constructor(private readonly database: PrismaClient) {}

  /** Returns the next references after a Shikimori ID, in text order. */
  references(after: string | null, limit: number): Promise<ShikimoriCatalogReference[]> {
    return this.database.catalogReference
      .findMany({
        where: {
          source: SHIKIMORI_REFERENCE_SOURCE,
          ...(after === null ? {} : { externalId: { gt: after } }),
        },
        orderBy: { externalId: 'asc' },
        take: limit,
        select: { externalId: true, catalogId: true },
      })
      .then((rows) =>
        rows.map((row) => ({ shikimoriId: row.externalId, catalogId: row.catalogId })),
      );
  }

  /** Returns the catalog IDs of Shikimori IDs. An ID outside the catalog gives no entry. */
  async catalogIds(shikimoriIds: string[]): Promise<Map<string, string>> {
    if (!shikimoriIds.length) return new Map();

    const rows = await this.database.catalogReference.findMany({
      where: { source: SHIKIMORI_REFERENCE_SOURCE, externalId: { in: shikimoriIds } },
      select: { externalId: true, catalogId: true },
    });

    return new Map(rows.map((row) => [row.externalId, row.catalogId]));
  }

  /**
   * Writes the fields of one catalog item. An undefined field keeps the stored value. The release
   * date and the year are written only when the item has none. Returns true when the snapshot
   * changed, so that the caller publishes it to the library entries.
   */
  async write(
    catalogId: string,
    fields: ShikimoriCatalogFields,
    prequelIds?: string[],
  ): Promise<boolean> {
    const data: Prisma.CatalogItemUpdateManyMutationInput = {};

    if (fields.shikimoriViewers !== undefined) data.shikimoriViewers = fields.shikimoriViewers;

    if (fields.franchise !== undefined) data.franchise = fields.franchise;

    if (fields.releaseState !== undefined) data.releaseState = fields.releaseState;

    if (fields.isAdult !== undefined) data.isAdult = fields.isAdult;

    if (fields.shikimoriKind !== undefined) data.shikimoriKind = fields.shikimoriKind;

    if (prequelIds !== undefined) data.prequelIds = prequelIds.filter((id) => id !== catalogId);

    if (Object.keys(data).length)
      await this.database.catalogItem.updateMany({ where: { id: catalogId }, data });

    if (fields.releaseDate !== undefined)
      await this.database.catalogItem.updateMany({
        where: { id: catalogId, releaseDate: null },
        data: { releaseDate: new Date(`${fields.releaseDate}T00:00:00Z`) },
      });

    return fields.year === undefined ? false : this.fillYear(catalogId, fields.year);
  }

  /**
   * Adds the year to the snapshot of an item without one, and to its copy in the search columns,
   * in one statement. The row lock keeps the fields that a concurrent refresh writes. Returns
   * false when the item already has a year.
   */
  private fillYear(catalogId: string, year: number): Promise<boolean> {
    return this.database.$transaction(async (transaction) => {
      const [row] = await transaction.$queryRaw<
        Array<{ snapshot: Snapshot; alternativeTitles: string[] }>
      >`
        SELECT "snapshot", "alternativeTitles" FROM "CatalogItem"
        WHERE "id" = ${catalogId}::uuid AND "year" IS NULL
        FOR UPDATE`;

      if (!row) return false;

      await transaction.catalogItem.update({
        where: { id: catalogId },
        data: await catalogItemData(transaction, { ...row.snapshot, year }, row.alternativeTitles),
      });

      return true;
    });
  }

  /**
   * Returns the cursor of the latest earlier job when Shikimori stopped it with HTTP 403, or null.
   * The next job continues there.
   */
  async deniedCursor(jobId: string): Promise<string | null> {
    const [row] = await this.database.$queryRaw<
      Array<{ cursor: string | null; error: string | null; state: string }>
    >`
      SELECT "cursor", "error", "state" FROM "QuickMarkingJob"
      WHERE "job" = ${QuickMarkingJobKind.Shikimori} AND "id" <> ${jobId}::uuid
        AND "createdAt" <= (SELECT "createdAt" FROM "QuickMarkingJob" WHERE "id" = ${jobId}::uuid)
      ORDER BY "createdAt" DESC
      LIMIT 1`;

    if (row?.state !== QuickMarkingJobState.Failed || row.error !== SHIKIMORI_CATALOG_DENIED_REASON)
      return null;

    return row.cursor;
  }
}
