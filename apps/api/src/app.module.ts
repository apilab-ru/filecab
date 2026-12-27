import { AccountController } from './auth/account.controller';
import { PublicLibraryController } from './library/public-library.controller';
import { PAGE_RULES } from '@filecab/contracts';
import { ReplicationController } from './library/replication.controller';
import { LibraryController, LibraryInputGuard } from './library/library.controller';
import { LibraryMutationService } from './library/mutation.service';
import { Module, type DynamicModule } from '@nestjs/common';
import type { ApiEnvironment } from './config/environment';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import type { GoogleIdentityProvider } from './auth/google';
import { CoreModule } from './core/core.module';
import { CatalogEnrichmentModule } from './catalog-enrichment/catalog-enrichment.module';
import {
  DEFAULT_CATALOG_ENRICHMENT_OPTIONS,
  type CatalogEnrichmentOptions,
} from './catalog-enrichment/catalog-enrichment-options';
import { CatalogJobsAdminController } from './catalog-jobs/catalog-jobs-admin.controller';
import { CatalogJobsService } from './catalog-jobs/catalog-jobs.service';
import { CatalogImportModule } from './catalog-import/catalog-import.module';
import {
  DEFAULT_CATALOG_IMPORT_OPTIONS,
  type CatalogImportOptions,
} from './catalog-import/catalog-import-options';
import { CatalogPosterModule } from './catalog-poster/catalog-poster.module';
import {
  DEFAULT_CATALOG_POSTER_OPTIONS,
  type CatalogPosterOptions,
} from './catalog-poster/catalog-poster-options';
import { CatalogSearchModule } from './catalog-search/catalog-search.module';
import { ErrorReportAdminController } from './instrumentation/error-report-admin.controller';
import { HealthController } from './health/health.controller';
import { DATABASE_READINESS, PostgresReadiness, type DatabaseReadiness } from './health/readiness';
import { CatalogController } from './catalog/catalog.controller';
import { tmdbGenreAdapters } from './catalog/tmdb.registration';
import { CATALOG_DEFAULT_PROVIDERS, CatalogSearchService } from './catalog/catalog-search.service';
import { CatalogGenreAdminController } from './catalog/catalog-genre-admin.controller';
import { CatalogGenreService } from './catalog/catalog-genre.service';
import { CatalogCacheAdminController } from './catalog/catalog-cache-admin.controller';
import { PageRulesController } from './page-rules/page-rules.controller';
import { SERVED_PAGE_RULES, servePageRules } from './page-rules/served-page-rules';
import { ListSyncController } from './list-sync/list-sync.controller';
import { ListSyncService } from './list-sync/list-sync.service';
import { ListSyncRunner } from './list-sync/list-sync-runner';
import { CatalogMatchController } from './catalog-match/catalog-match.controller';
import { CatalogMatchRunner } from './catalog-match/catalog-match-runner';
import { CatalogMatchService } from './catalog-match/catalog-match.service';
import { CatalogRefreshAdminController } from './catalog-refresh/catalog-refresh-admin.controller';
import { CatalogRefreshRunner } from './catalog-refresh/catalog-refresh-runner';
import { CredentialCipher } from './list-sync/credential-cipher';
import type { ListSyncAdapter } from './list-sync/list-sync-adapter';
import { ProviderRateLimiter, type RateWindow } from './list-sync/provider-rate-limiter';
import { ShikimoriListAdapter } from './list-sync/shikimori-list.adapter';
import type { PrismaClient } from './generated/prisma/client';

/**
 * Configures external list adapters and the job poll interval. Null disables polling.
 * Without adapters, the adapters of the enabled providers are used.
 */
export interface ListSyncOptions {
  adapters?: ListSyncAdapter[];
  pollMs: number | null;
}

/** Configures the catalog data job. Null disables polling. `pace` waits after provider requests. */
export interface CatalogMatchOptions {
  pollMs: number | null;
  pace?: (provider: string) => number;
}

/**
 * Configures the catalog detail refresh job. Null disables polling and the interval start.
 * `pace` waits after provider requests.
 */
export interface CatalogRefreshOptions {
  pollMs: number | null;
  pace?: (provider: string) => number;
}

/** Configures the modules of the catalog import features. Absent options keep the defaults. */
export interface CatalogModuleOptions {
  import?: CatalogImportOptions;
  poster?: CatalogPosterOptions;
  enrichment?: CatalogEnrichmentOptions;
}

/** Polls for catalog data jobs every 5 seconds by default. */
const CATALOG_MATCH_POLL_MS = 5000;

/** Checks for due and ready detail refresh jobs every minute by default. */
const CATALOG_REFRESH_POLL_MS = 60_000;

/** Injects the external list adapters. */
const LIST_SYNC_ADAPTERS = Symbol('LIST_SYNC_ADAPTERS');

/** Shikimori allows 5 requests a second and 90 a minute. Keep space for bursts and OAuth. */
const SHIKIMORI_RATE: RateWindow[] = [
  { windowMs: 1000, max: 4 },
  { windowMs: 60_000, max: 80 },
];

/** Builds the list adapters of the enabled providers. */
function providerListAdapters(
  environment: ApiEnvironment,
  database: PrismaClient,
): ListSyncAdapter[] {
  const shikimori = environment.providers.shikimori;

  if (
    !shikimori.enabled ||
    !shikimori.clientId ||
    !shikimori.clientSecret ||
    !shikimori.callbackUrl ||
    !shikimori.userAgent
  )
    return [];

  return [
    new ShikimoriListAdapter(
      {
        origin: shikimori.origin,
        clientId: shikimori.clientId,
        clientSecret: shikimori.clientSecret,
        callbackUrl: shikimori.callbackUrl,
        userAgent: shikimori.userAgent,
      },
      new ProviderRateLimiter(database, 'shikimori', SHIKIMORI_RATE),
    ),
  ];
}

/** Polls for list jobs every 2 seconds by default. */
const LIST_SYNC_POLL_MS = 2000;

@Module({})
export class AppModule {
  static configure(
    environment: ApiEnvironment,
    readiness?: DatabaseReadiness,
    google?: GoogleIdentityProvider,
    listSync: ListSyncOptions = { pollMs: LIST_SYNC_POLL_MS },
    catalogMatch: CatalogMatchOptions = { pollMs: CATALOG_MATCH_POLL_MS },
    catalogRefresh: CatalogRefreshOptions = { pollMs: CATALOG_REFRESH_POLL_MS },
    modules: CatalogModuleOptions = {},
  ): DynamicModule {
    const cipher = environment.encryptionKey
      ? new CredentialCipher(environment.encryptionKey)
      : null;

    return {
      module: AppModule,
      imports: [
        CoreModule.register(environment, google),
        CatalogSearchModule,
        CatalogPosterModule.register(modules.poster ?? DEFAULT_CATALOG_POSTER_OPTIONS),
        CatalogImportModule.register(modules.import ?? DEFAULT_CATALOG_IMPORT_OPTIONS),
        CatalogEnrichmentModule.register(modules.enrichment ?? DEFAULT_CATALOG_ENRICHMENT_OPTIONS),
      ],
      controllers: [
        HealthController,
        ErrorReportAdminController,
        AuthController,
        LibraryController,
        AccountController,
        PublicLibraryController,
        ReplicationController,
        CatalogController,
        CatalogGenreAdminController,
        CatalogCacheAdminController,
        PageRulesController,
        ListSyncController,
        CatalogMatchController,
        CatalogRefreshAdminController,
        CatalogJobsAdminController,
      ],
      providers: [
        { provide: SERVED_PAGE_RULES, useFactory: () => servePageRules(PAGE_RULES) },
        LibraryInputGuard,
        {
          provide: CatalogGenreService,
          inject: [AuthService],
          useFactory: (auth: AuthService) =>
            new CatalogGenreService(
              auth.database,
              environment.catalog,
              tmdbGenreAdapters(environment, auth.database),
            ),
        },
        {
          provide: LIST_SYNC_ADAPTERS,
          inject: [AuthService],
          useFactory: (auth: AuthService) =>
            listSync.adapters ?? providerListAdapters(environment, auth.database),
        },
        {
          provide: ListSyncService,
          inject: [AuthService, LIST_SYNC_ADAPTERS],
          useFactory: (auth: AuthService, adapters: ListSyncAdapter[]) =>
            new ListSyncService(
              auth.database,
              adapters,
              cipher,
              `${environment.websiteOrigins[0]}/settings`,
            ),
        },
        {
          provide: ListSyncRunner,
          inject: [AuthService, LibraryMutationService, LIST_SYNC_ADAPTERS],
          useFactory: (
            auth: AuthService,
            mutations: LibraryMutationService,
            adapters: ListSyncAdapter[],
          ) => new ListSyncRunner(auth.database, adapters, cipher, mutations, listSync.pollMs),
        },
        {
          provide: CatalogMatchService,
          inject: [AuthService, CatalogSearchService],
          useFactory: (auth: AuthService, catalog: CatalogSearchService) =>
            new CatalogMatchService(auth.database, (category) => {
              const provider = CATALOG_DEFAULT_PROVIDERS[category];

              return catalog
                .capabilities()
                .providers.some(
                  (item) => item.provider === provider && item.categories.includes(category),
                )
                ? provider
                : null;
            }),
        },
        {
          provide: CatalogMatchRunner,
          inject: [AuthService, CatalogSearchService, LibraryMutationService],
          useFactory: (
            auth: AuthService,
            catalog: CatalogSearchService,
            mutations: LibraryMutationService,
          ) =>
            new CatalogMatchRunner(
              auth.database,
              catalog,
              mutations,
              catalogMatch.pollMs,
              catalogMatch.pace,
            ),
        },
        {
          provide: CatalogJobsService,
          inject: [AuthService],
          useFactory: (auth: AuthService) => new CatalogJobsService(auth.database),
        },
        {
          provide: CatalogRefreshRunner,
          inject: [AuthService, CatalogSearchService, LibraryMutationService],
          useFactory: (
            auth: AuthService,
            catalog: CatalogSearchService,
            mutations: LibraryMutationService,
          ) =>
            new CatalogRefreshRunner(
              auth.database,
              catalog,
              mutations,
              environment.catalog.refreshIntervalSeconds * 1000,
              catalogRefresh.pollMs,
              catalogRefresh.pace,
            ),
        },
        {
          provide: DATABASE_READINESS,
          useFactory: () => readiness ?? new PostgresReadiness(environment.databaseUrl),
        },
      ],
    };
  }
}
