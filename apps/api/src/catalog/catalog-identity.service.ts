import {
  ApiErrorCode,
  mergeCatalogSnapshots,
  referenceKey,
  type CatalogRecord,
  type Category,
  type Granularity,
  type Snapshot,
} from '@filecab/contracts';
import { randomUUID } from 'node:crypto';
import type { PrismaClient, Prisma } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import type { CatalogGenreResolver } from './catalog-genre-resolver';

/** Converts a domain value to JSON accepted by Prisma. */
function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/** Detects retryable catalog identity races without exposing database details. */
function isIdentityRace(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'P2002' || error.code === 'P2034')
  );
}

/** Persists stable catalog identities independently of owner-library documents. */
export class CatalogIdentityService {
  constructor(
    private readonly database: PrismaClient,
    private readonly genres: CatalogGenreResolver,
  ) {}

  /** Returns the IDs of one reference source that already have a catalog identity. */
  async storedIds(source: string, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();

    const rows = await this.database.catalogReference.findMany({
      where: { source, externalId: { in: ids } },
      select: { externalId: true },
    });

    return new Set(rows.map((row) => row.externalId));
  }

  /**
   * Resolves the identity by the references and safely enriches the matching catalog record.
   * Other names replace the stored names. An empty list keeps them.
   */
  async observe(
    category: Category,
    granularity: Granularity,
    snapshot: Snapshot,
    alternativeTitles: string[] = [],
  ): Promise<CatalogRecord> {
    const references = [
      ...new Map(
        snapshot.references.map((reference) => [referenceKey(reference), reference]),
      ).values(),
    ];

    if (!references.length)
      throw new ApiException(409, ApiErrorCode.Conflict, 'Catalog identity is required');

    return this.observeWithRetry(category, granularity, snapshot, references, alternativeTitles, 0);
  }

  /** Retries a uniqueness race after rolling back the failed transaction. */
  private async observeWithRetry(
    category: Category,
    granularity: Granularity,
    snapshot: Snapshot,
    references: Snapshot['references'],
    alternativeTitles: string[],
    attempt: number,
  ): Promise<CatalogRecord> {
    try {
      return await this.database.$transaction(
        async (transaction) => {
          const known = await transaction.catalogReference.findMany({
            where: {
              OR: references.map(({ source, id }) => ({ source, externalId: id })),
            },
            include: { catalog: true },
          });
          const catalogIds = [...new Set(known.map((reference) => reference.catalogId))];

          if (catalogIds.length > 1)
            throw new ApiException(409, ApiErrorCode.Conflict, 'Catalog references conflict');

          const catalogId = catalogIds[0] ?? randomUUID();
          const current = known[0]?.catalog;

          if (current && (current.category !== category || current.granularity !== granularity))
            throw new ApiException(409, ApiErrorCode.Conflict, 'Catalog identity conflicts');

          const merged = current
            ? mergeCatalogSnapshots(current.snapshot as unknown as Snapshot, snapshot)
            : snapshot;
          // Resolving after the merge also replaces provider genres that older records stored.
          const storedSnapshot = { ...merged, genres: await this.genres.resolve(merged.genres) };
          const names = alternativeTitles.length
            ? alternativeTitles
            : (current?.alternativeTitles ?? []);

          if (current) {
            await transaction.catalogItem.update({
              where: { id: catalogId },
              data: { snapshot: json(storedSnapshot), alternativeTitles: names },
            });
          } else {
            await transaction.catalogItem.create({
              data: {
                id: catalogId,
                category,
                granularity,
                snapshot: json(storedSnapshot),
                alternativeTitles: names,
              },
            });
          }

          const knownKeys = new Set(
            known.map((reference) =>
              referenceKey({ source: reference.source, id: reference.externalId }),
            ),
          );
          const additionalReferences = references.filter(
            (reference) => !knownKeys.has(referenceKey(reference)),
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
      if (!isIdentityRace(error) || attempt >= 2) throw error;

      return this.observeWithRetry(
        category,
        granularity,
        snapshot,
        references,
        alternativeTitles,
        attempt + 1,
      );
    }
  }
}
