import type { ApiEnvironment } from '../config/environment';
import type { PrismaClient } from '../generated/prisma/client';
import { LibraryMutationService } from '../library/mutation.service';
import { ProviderRateLimiter } from '../list-sync/provider-rate-limiter';
import type { CatalogGenreAdapter } from './catalog-genre.service';
import type { CatalogIdentityService } from './catalog-identity.service';
import type { CatalogSearchAdapter } from './catalog-search.service';
import { TmdbAdapter } from './tmdb.adapter';
import { TmdbGenreAdapter } from './tmdb-genre.adapter';
import { TmdbClient } from './tmdb.client';
import { TmdbCooldownGate } from './tmdb.gate';
import { TMDB_PROVIDER } from './tmdb.models';

/** What the TMDB adapter can use. */
export interface TmdbAdapterDependencies {
  environment: ApiEnvironment;
  identity: CatalogIdentityService;
  database: PrismaClient;
}

/** Builds a client over the shared rate limit and cooldown, or returns null without TMDB. */
function createTmdbClient(
  environment: ApiEnvironment,
  database: PrismaClient,
  retries: number,
): TmdbClient | null {
  const { enabled, accessToken, origin, requestsPerSecond } = environment.providers.tmdb;

  if (!enabled || !accessToken) return null;

  const gate = new TmdbCooldownGate(
    database,
    new ProviderRateLimiter(database, TMDB_PROVIDER, [{ windowMs: 1000, max: requestsPerSecond }]),
  );

  return new TmdbClient(
    { origin, accessToken, timeoutMs: environment.catalog.budgets.timeoutMs, retries },
    gate,
  );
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
  const { retries, concurrency } = environment.catalog.budgets;
  const client = createTmdbClient(environment, database, retries);

  if (!client) return null;

  const { imageOrigin } = environment.providers.tmdb;
  // Publishing needs only the database, so the adapter does not depend on the library module.
  const mutations = new LibraryMutationService(database);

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

/** Lists the TMDB genre dictionary adapter for CatalogGenreService. */
export function tmdbGenreAdapters(
  environment: ApiEnvironment,
  database: PrismaClient,
): CatalogGenreAdapter[] {
  // CatalogGenreService retries within its own budget, so the client does not retry.
  const client = createTmdbClient(environment, database, 0);

  return client ? [new TmdbGenreAdapter(client)] : [];
}
