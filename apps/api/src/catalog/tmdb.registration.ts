import type { ApiEnvironment } from '../config/environment';
import type { PrismaClient } from '../generated/prisma/client';
import { LibraryMutationService } from '../library/mutation.service';
import { ProviderRateLimiter } from '../list-sync/provider-rate-limiter';
import type { CatalogIdentityService } from './catalog-identity.service';
import type { CatalogSearchAdapter } from './catalog-search.service';
import { TmdbAdapter } from './tmdb.adapter';
import { TmdbClient } from './tmdb.client';
import { TmdbCooldownGate } from './tmdb.gate';
import { TMDB_PROVIDER } from './tmdb.models';

/** What the TMDB adapter can use. */
export interface TmdbAdapterDependencies {
  environment: ApiEnvironment;
  identity: CatalogIdentityService;
  database: PrismaClient;
}

/**
 * Builds the TMDB adapter, or returns null when TMDB is disabled. The catalog jobs call it to get
 * the typed import operations. All adapters share one rate limit through the database.
 */
export function createTmdbAdapter({
  environment,
  identity,
  database,
}: TmdbAdapterDependencies): TmdbAdapter | null {
  const { enabled, accessToken, origin, imageOrigin, requestsPerSecond } =
    environment.providers.tmdb;

  if (!enabled || !accessToken) return null;

  const { timeoutMs, retries, concurrency } = environment.catalog.budgets;
  const gate = new TmdbCooldownGate(
    database,
    new ProviderRateLimiter(database, TMDB_PROVIDER, [{ windowMs: 1000, max: requestsPerSecond }]),
  );
  // Publishing needs only the database, so the adapter does not depend on the library module.
  const mutations = new LibraryMutationService(database);
  const client = new TmdbClient({ origin, accessToken, timeoutMs, retries }, gate);

  return new TmdbAdapter(client, identity, {
    imageOrigin,
    concurrency,
    publishEntries: (catalogId) => mutations.refreshCatalogEntries(catalogId),
  });
}

/** Lists the TMDB adapter of the deployment for the adapter registry in CoreModule. */
export function tmdbAdapters(dependencies: TmdbAdapterDependencies): CatalogSearchAdapter[] {
  const adapter = createTmdbAdapter(dependencies);

  return adapter ? [adapter] : [];
}
