import {
  ApiErrorCode,
  mergeCatalogSnapshots,
  referenceKey,
  type CatalogRecord,
  type Category,
  type Granularity,
  type ProviderReference,
  type Snapshot,
} from '@filecab/contracts';
import { randomUUID } from 'node:crypto';
import { CatalogImportEntryState } from '../catalog-import/models/catalog-import-entry-state';
import { isWriteConflict } from '../database/write-conflict';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import type { CatalogGenreResolver } from './catalog-genre-resolver';
import { alternativeTitlesFrom, MAX_ITEM_NAMES } from './alternative-titles';
import { catalogItemData } from './catalog-item-data';
import type { CatalogObserveOptions } from './catalog-observe-options';
import { sleep } from './provider-pause';

/** Parallel writes of an import often conflict, so a write has this many attempts after the first. */
const MAX_RACE_RETRIES = 9;

/** The longest wait before a retry. */
const MAX_RACE_WAIT_MS = 500;

/** Detects retryable catalog identity races without exposing database details. */
function isIdentityRace(error: unknown): boolean {
  return isWriteConflict(error) || (error as { code?: unknown } | null)?.code === 'P2002';
}

/** Persists stable catalog identities independently of owner-library documents. */
export class CatalogIdentityService {
  constructor(
    private readonly database: PrismaClient,
    private readonly genres: CatalogGenreResolver,
  ) {}

  /**
   * Returns the IDs of one reference source that already have a catalog identity. `kind` leaves
   * out the items of another category or granularity.
   */
  async storedIds(
    source: string,
    ids: string[],
    kind?: { category: Category; granularity: Granularity },
  ): Promise<Set<string>> {
    if (!ids.length) return new Set();

    const rows = await this.database.catalogReference.findMany({
      where: { source, externalId: { in: ids }, ...(kind ? { catalog: kind } : {}) },
      select: { externalId: true },
    });

    return new Set(rows.map((row) => row.externalId));
  }

  /**
   * Returns the catalog IDs by the reference IDs whose item has a successful TMDB read. An item
   * or a reference that TMDB no longer has is left out, because its detail is not deliverable.
   */
  async fetchedIds(source: string, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();

    const missing = await this.database.catalogImportEntry.findMany({
      where: { source, externalId: { in: ids }, state: CatalogImportEntryState.Missing },
      select: { externalId: true },
    });
    const missingIds = new Set(missing.map((entry) => entry.externalId));

    const rows = await this.database.catalogReference.findMany({
      where: {
        source,
        externalId: { in: ids },
        catalog: { fetchedAt: { not: null }, upstreamMissing: false },
      },
      select: { externalId: true, catalogId: true },
    });

    return new Map(
      rows
        .filter((row) => !missingIds.has(row.externalId))
        .map((row) => [row.externalId, row.catalogId]),
    );
  }

  /** Returns the IDs of one reference source whose catalog item has the anime mark. */
  async animeIds(source: string, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();

    const rows = await this.database.catalogReference.findMany({
      where: { source, externalId: { in: ids }, catalog: { isAnime: true } },
      select: { externalId: true },
    });

    return new Set(rows.map((row) => row.externalId));
  }

  /**
   * Resolves the identity by the references and safely enriches the matching catalog record.
   * Other names replace the stored names, or join them with `keepNames`. An empty list keeps them.
   */
  async observe(
    category: Category,
    granularity: Granularity,
    snapshot: Snapshot,
    alternativeTitles: string[] = [],
    options: CatalogObserveOptions = {},
  ): Promise<CatalogRecord> {
    const references = [
      ...new Map(
        snapshot.references.map((reference) => [referenceKey(reference), reference]),
      ).values(),
    ];

    if (!references.length)
      throw new ApiException(409, ApiErrorCode.Conflict, 'Catalog identity is required');

    return this.observeWithRetry(
      category,
      granularity,
      snapshot,
      references,
      alternativeTitles,
      options,
      0,
    );
  }

  /**
   * Retries an identity race after rolling back the failed transaction. The random wait keeps
   * the parallel writes apart.
   */
  private async observeWithRetry(
    category: Category,
    granularity: Granularity,
    snapshot: Snapshot,
    references: Snapshot['references'],
    alternativeTitles: string[],
    options: CatalogObserveOptions,
    attempt: number,
  ): Promise<CatalogRecord> {
    // The transaction holds a connection, so nothing in it can wait for another connection.
    const resolveGenres = await this.genres.prepare();

    try {
      return await this.database.$transaction(
        async (transaction) => {
          const found = await transaction.catalogReference.findMany({
            where: {
              OR: references.map(({ source, id }) => ({ source, externalId: id })),
            },
            include: { catalog: true },
          });
          const severalItems = new Set(found.map((reference) => reference.catalogId)).size > 1;
          const owner = severalItems
            ? found.find((reference) => reference.source === options.primarySource)
            : found[0];

          if (severalItems && !owner)
            throw new ApiException(409, ApiErrorCode.Conflict, 'Catalog references conflict');

          const catalogId = owner?.catalogId ?? randomUUID();
          const current = owner?.catalog;
          const known = found.filter((reference) => reference.catalogId === catalogId);
          const foreignKeys = new Set(
            found
              .filter((reference) => reference.catalogId !== catalogId)
              .map(({ source, externalId }) => referenceKey({ source, id: externalId })),
          );
          const isForeign = (reference: ProviderReference) =>
            foreignKeys.has(referenceKey(reference));
          const incoming = foreignKeys.size
            ? { ...snapshot, references: references.filter((item) => !isForeign(item)) }
            : snapshot;

          if (current && (current.category !== category || current.granularity !== granularity))
            throw new ApiException(409, ApiErrorCode.Conflict, 'Catalog identity conflicts');

          const stored = current ? (current.snapshot as unknown as Snapshot) : null;
          let merged = stored ? mergeCatalogSnapshots(stored, incoming) : incoming;

          if (options.merge)
            merged = options.merge(stored, incoming, catalogId, {
              fetchedAt: current?.fetchedAt ?? null,
              foreignReferences: references.filter(isForeign),
            });

          // Resolving after the merge also replaces provider genres that older records stored.
          const storedSnapshot = { ...merged, genres: resolveGenres(merged.genres) };
          // The merge can keep other titles than the record has, so compare with the result.
          const otherNames = (names: string[]) =>
            alternativeTitlesFrom(names, storedSnapshot.titles, MAX_ITEM_NAMES);
          const storedNames = current?.alternativeTitles ?? [];
          // The merge keeps one title for each language. The title that it drops becomes a name.
          const titles = [stored, incoming].flatMap((item) => Object.values(item?.titles ?? {}));
          const incomingNames = otherNames(
            options.keepNames
              ? [...titles, ...storedNames, ...alternativeTitles]
              : alternativeTitles,
          );
          const names = incomingNames.length ? incomingNames : otherNames(storedNames);
          const data = {
            ...(await catalogItemData(transaction, storedSnapshot, names)),
            ...options.features,
            ...(options.popularity === undefined ? {} : { popularity: options.popularity }),
            ...(options.fetchedAt ? { fetchedAt: options.fetchedAt, upstreamMissing: false } : {}),
          };

          if (current) await transaction.catalogItem.update({ where: { id: catalogId }, data });
          else
            await transaction.catalogItem.create({
              data: { id: catalogId, category, granularity, ...data },
            });

          const knownKeys = new Set(
            known.map((reference) =>
              referenceKey({ source: reference.source, id: reference.externalId }),
            ),
          );
          const additionalReferences = references.filter(
            (reference) => !knownKeys.has(referenceKey(reference)) && !isForeign(reference),
          );

          if (additionalReferences.length)
            await transaction.catalogReference.createMany({
              data: additionalReferences.map((reference) => ({
                source: reference.source,
                externalId: reference.id,
                catalogId,
              })),
            });

          return {
            schemaVersion: 1,
            catalogId,
            category,
            granularity,
            snapshot: storedSnapshot,
            ...(names.length ? { alternativeTitles: names } : {}),
          };
        },
        { isolationLevel: 'Serializable' },
      );
    } catch (error) {
      if (!isIdentityRace(error) || attempt >= MAX_RACE_RETRIES) throw error;

      await sleep(Math.random() * Math.min(MAX_RACE_WAIT_MS, 20 * 2 ** attempt));

      return this.observeWithRetry(
        category,
        granularity,
        snapshot,
        references,
        alternativeTitles,
        options,
        attempt + 1,
      );
    }
  }
}
