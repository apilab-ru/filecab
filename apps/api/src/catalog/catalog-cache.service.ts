import { createHash } from 'node:crypto';
import type { CatalogSearchRequest, CatalogSearchResponse } from '@filecab/contracts';
import type { Prisma, PrismaClient } from '../generated/prisma/client';

const SEARCH_STALE_MS = 24 * 60 * 60 * 1000;
const SEARCH_CACHE_MAX_ROWS = 5000;
const SEARCH_CACHE_MAX_PAGES_PER_IDENTITY = 20;

/** Sorts JSON object keys recursively to make request hashes deterministic. */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);

  if (typeof value !== 'object' || value === null) return value;

  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, canonicalize(entry)]),
  );
}

/** Stores bounded search pages. */
export class CatalogCacheService {
  constructor(
    private readonly database: PrismaClient,
    private readonly searchTtlSeconds: number,
  ) {}

  /** Reads a cached page and reports whether its configured freshness window elapsed. */
  async getSearch(
    request: CatalogSearchRequest & { provider: string },
    allowStale: boolean,
    adapterSchemaVersion: number,
  ): Promise<{ response: CatalogSearchResponse; fetchedAt: Date; stale: boolean } | null> {
    const keys = this.searchKeys(request, adapterSchemaVersion);
    const now = new Date();
    const cached = await this.database.catalogSearchCache.findUnique({
      where: { requestKey: keys.requestKey },
    });

    if (!cached || (allowStale ? cached.staleUntil <= now : cached.expiresAt <= now)) return null;

    await this.database.catalogSearchCache.update({
      where: { requestKey: keys.requestKey },
      data: { lastAccessedAt: now },
    });

    return {
      response: cached.response as unknown as CatalogSearchResponse,
      fetchedAt: cached.fetchedAt,
      stale: cached.expiresAt <= now,
    };
  }

  /** Persists a successful page, replacing older results including valid empty pages. */
  async storeSearch(
    request: CatalogSearchRequest & { provider: string },
    response: CatalogSearchResponse,
    adapterSchemaVersion: number,
  ): Promise<void> {
    const now = new Date();
    const keys = this.searchKeys(request, adapterSchemaVersion);
    const cachedResponse: CatalogSearchResponse = {
      ...response,
      stale: false,
      cachedAt: now.toISOString(),
    };

    await this.database.$transaction(
      async (transaction) => {
        await transaction.catalogSearchCache.upsert({
          where: { requestKey: keys.requestKey },
          create: {
            requestKey: keys.requestKey,
            provider: request.provider,
            identityKey: keys.identityKey,
            page: request.page,
            response: cachedResponse as unknown as Prisma.InputJsonValue,
            fetchedAt: now,
            expiresAt: new Date(now.getTime() + this.searchTtlSeconds * 1000),
            staleUntil: new Date(now.getTime() + this.searchTtlSeconds * 1000 + SEARCH_STALE_MS),
            lastAccessedAt: now,
          },
          update: {
            identityKey: keys.identityKey,
            page: request.page,
            response: cachedResponse as unknown as Prisma.InputJsonValue,
            fetchedAt: now,
            expiresAt: new Date(now.getTime() + this.searchTtlSeconds * 1000),
            staleUntil: new Date(now.getTime() + this.searchTtlSeconds * 1000 + SEARCH_STALE_MS),
            lastAccessedAt: now,
          },
        });

        const identityPages = await transaction.catalogSearchCache.findMany({
          where: { identityKey: keys.identityKey },
          orderBy: { fetchedAt: 'desc' },
          select: { requestKey: true },
          skip: SEARCH_CACHE_MAX_PAGES_PER_IDENTITY,
        });

        if (identityPages.length)
          await transaction.catalogSearchCache.deleteMany({
            where: { requestKey: { in: identityPages.map((page) => page.requestKey) } },
          });

        const excessPages = await transaction.catalogSearchCache.findMany({
          orderBy: { lastAccessedAt: 'desc' },
          select: { requestKey: true },
          skip: SEARCH_CACHE_MAX_ROWS,
        });

        if (excessPages.length)
          await transaction.catalogSearchCache.deleteMany({
            where: { requestKey: { in: excessPages.map((page) => page.requestKey) } },
          });
      },
      { isolationLevel: 'Serializable' },
    );
  }

  /** Removes cached search pages of one provider, or of all providers. */
  async clear(provider?: string): Promise<{ searchPages: number }> {
    const searchPages = await this.database.catalogSearchCache.deleteMany({
      where: provider ? { provider } : {},
    });

    return { searchPages: searchPages.count };
  }

  /** Hashes full request identity separately from its bounded page mapping identity. */
  private searchKeys(
    request: CatalogSearchRequest & { provider: string },
    adapterSchemaVersion: number,
  ): {
    requestKey: string;
    identityKey: string;
  } {
    const { page, ...identity } = request;
    const identityKey = this.hash({ contractSchema: 1, adapterSchemaVersion, ...identity });

    return {
      identityKey,
      requestKey: this.hash({ contractSchema: 1, adapterSchemaVersion, ...identity, page }),
    };
  }

  /** Creates a stable SHA-256 cache key without storing raw search text in the key. */
  private hash(value: unknown): string {
    return createHash('sha256')
      .update(JSON.stringify(canonicalize(value)))
      .digest('hex');
  }
}
