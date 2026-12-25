import { createHash } from 'node:crypto';
import type {
  CatalogRecord,
  CatalogSearchRequest,
  CatalogSearchResponse,
  Category,
  Granularity,
  Snapshot,
} from '@filecab/contracts';
import type { PrismaClient } from '../generated/prisma/client';

const SEARCH_STALE_MS = 24 * 60 * 60 * 1000;

/** A cache hit updates the last access time of a page at most this often. */
const SEARCH_ACCESS_INTERVAL_MS = 60 * 60 * 1000;
const SEARCH_CACHE_MAX_ROWS = 5000;
const SEARCH_CACHE_MAX_PAGES_PER_IDENTITY = 20;

/** Holds a cached page with its catalog items, in the order of the page. */
interface CachedPageRow {
  fetchedAt: Date;
  expiresAt: Date;
  staleUntil: Date;
  lastAccessedAt: Date;
  hasMore: boolean;
  total: number | null;
  limitation: CatalogSearchResponse['limitation'] | null;
  expected: number;
  items: Array<{
    catalogId: string;
    category: Category;
    granularity: Granularity;
    snapshot: Snapshot;
    alternativeTitles: string[];
  }>;
}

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
    // One query reads the page and its current catalog items in the order of the page.
    const [cached] = await this.database.$queryRaw<CachedPageRow[]>`
      SELECT
        page."fetchedAt", page."expiresAt", page."staleUntil", page."lastAccessedAt",
        page."hasMore", page."total", page."limitation",
        cardinality(page."catalogIds")::int AS expected,
        COALESCE(
          jsonb_agg(
            jsonb_build_object(
              'catalogId', item."id",
              'category', item."category",
              'granularity', item."granularity",
              'snapshot', item."snapshot",
              'alternativeTitles', to_jsonb(item."alternativeTitles")
            )
            ORDER BY ids.position
          ) FILTER (WHERE item."id" IS NOT NULL),
          '[]'::jsonb
        ) AS items
      FROM "CatalogSearchCache" AS page
      LEFT JOIN LATERAL unnest(page."catalogIds") WITH ORDINALITY AS ids(id, position) ON true
      LEFT JOIN "CatalogItem" AS item ON item."id" = ids.id AND NOT item."isAnime"
      WHERE page."requestKey" = ${keys.requestKey}
      GROUP BY page."requestKey"
    `;

    if (!cached || (allowStale ? cached.staleUntil <= now : cached.expiresAt <= now)) return null;

    // A page whose catalog item no longer exists or got the anime mark is a miss.
    if (cached.items.length !== cached.expected) return null;

    if (now.getTime() - cached.lastAccessedAt.getTime() >= SEARCH_ACCESS_INTERVAL_MS)
      await this.database.catalogSearchCache.updateMany({
        where: { requestKey: keys.requestKey },
        data: { lastAccessedAt: now },
      });

    const results: CatalogRecord[] = cached.items.map(({ alternativeTitles, ...item }) => ({
      schemaVersion: 1,
      ...item,
      ...(alternativeTitles.length ? { alternativeTitles } : {}),
    }));

    return {
      response: {
        schemaVersion: 1,
        locale: request.locale,
        page: request.page,
        results,
        hasMore: cached.hasMore,
        ...(cached.total !== null ? { total: cached.total } : {}),
        ...(cached.limitation ? { limitation: cached.limitation } : {}),
      },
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
    const page = {
      catalogIds: response.results.map((record) => record.catalogId),
      hasMore: response.hasMore,
      total: response.total ?? null,
      limitation: response.limitation ?? null,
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
            ...page,
            fetchedAt: now,
            expiresAt: new Date(now.getTime() + this.searchTtlSeconds * 1000),
            staleUntil: new Date(now.getTime() + this.searchTtlSeconds * 1000 + SEARCH_STALE_MS),
            lastAccessedAt: now,
          },
          update: {
            identityKey: keys.identityKey,
            page: request.page,
            ...page,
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
