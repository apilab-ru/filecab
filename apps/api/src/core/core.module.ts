import { Global, Module, type DynamicModule } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { AUTH_ENVIRONMENT, GOOGLE_IDENTITY } from '../auth/credentials';
import { GoogleOAuthProvider, type GoogleIdentityProvider } from '../auth/google';
import { CatalogCacheService } from '../catalog/catalog-cache.service';
import { CatalogGenreResolver } from '../catalog/catalog-genre-resolver';
import { CatalogIdentityService } from '../catalog/catalog-identity.service';
import { CatalogOperatorGuard } from '../catalog/catalog-operator';
import { CatalogSearchService } from '../catalog/catalog-search.service';
import { KinopoiskDayBudget } from '../catalog/kinopoisk-day-budget';
import { KinopoiskDevAdapter } from '../catalog/kinopoisk-dev.adapter';
import { SmotretAnimeAdapter } from '../catalog/smotret-anime.adapter';
import { tmdbAdapters } from '../catalog/tmdb.registration';
import type { ApiEnvironment } from '../config/environment';
import { DATABASE_CLIENT } from '../database/database.token';
import { LibraryMutationService } from '../library/mutation.service';
import { LibraryPreviewSigner } from '../library/preview';

/**
 * Provides the services that all feature modules share: the environment (`AUTH_ENVIRONMENT`),
 * the Prisma client (`DATABASE_CLIENT`), authentication, the operator guard, catalog identity and
 * provider search, and library mutations. It is global, so feature modules only inject them.
 */
@Global()
@Module({})
export class CoreModule {
  static register(environment: ApiEnvironment, google?: GoogleIdentityProvider): DynamicModule {
    const providers = [
      { provide: AUTH_ENVIRONMENT, useValue: environment },
      {
        provide: GOOGLE_IDENTITY,
        useFactory: () => google ?? new GoogleOAuthProvider(environment),
      },
      AuthService,
      AuthGuard,
      CatalogOperatorGuard,
      {
        provide: DATABASE_CLIENT,
        inject: [AuthService],
        useFactory: (auth: AuthService) => auth.database,
      },
      {
        provide: CatalogCacheService,
        inject: [AuthService],
        useFactory: (auth: AuthService) =>
          new CatalogCacheService(auth.database, environment.catalog.searchCacheTtlSeconds),
      },
      {
        provide: CatalogIdentityService,
        inject: [AuthService],
        useFactory: (auth: AuthService) =>
          new CatalogIdentityService(auth.database, new CatalogGenreResolver(auth.database)),
      },
      {
        provide: CatalogSearchService,
        inject: [AuthService, CatalogCacheService, CatalogIdentityService],
        useFactory: (
          auth: AuthService,
          cache: CatalogCacheService,
          identity: CatalogIdentityService,
        ) => {
          const adapters = [
            ...(environment.providers.smotret.enabled
              ? [
                  new SmotretAnimeAdapter(
                    environment.providers.smotret.origin,
                    environment.catalog,
                    identity,
                    'Filecab catalog integration',
                  ),
                ]
              : []),
            ...tmdbAdapters({ environment, identity, database: auth.database }),
            ...(environment.providers.kinopoisk.enabled && environment.providers.kinopoisk.apiKey
              ? [
                  new KinopoiskDevAdapter(
                    environment.providers.kinopoisk.origin,
                    environment.providers.kinopoisk.apiKey,
                    identity,
                    undefined,
                    new KinopoiskDayBudget(
                      auth.database,
                      environment.providers.kinopoisk.dailyRequests,
                    ),
                  ),
                ]
              : []),
          ];

          return new CatalogSearchService(adapters, cache);
        },
      },
      {
        provide: LibraryMutationService,
        inject: [AuthService],
        useFactory: (auth: AuthService) =>
          new LibraryMutationService(
            auth.database,
            new LibraryPreviewSigner(environment.sessionSecret),
          ),
      },
    ];

    return {
      module: CoreModule,
      providers,
      exports: [
        AUTH_ENVIRONMENT,
        DATABASE_CLIENT,
        AuthService,
        AuthGuard,
        CatalogOperatorGuard,
        CatalogCacheService,
        CatalogIdentityService,
        CatalogSearchService,
        LibraryMutationService,
      ],
    };
  }
}
