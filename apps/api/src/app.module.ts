import { AccountController } from './auth/account.controller';
import { PublicLibraryController } from './library/public-library.controller';
import { PAGE_RULES } from '@filecab/contracts';
import { ReplicationController } from './library/replication.controller';
import { LibraryController, LibraryInputGuard } from './library/library.controller';
import { Module, type DynamicModule } from '@nestjs/common';
import type { ApiEnvironment } from './config/environment';
import { AuthController } from './auth/auth.controller';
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
import { CatalogGenreAdminController } from './catalog/catalog-genre-admin.controller';
import { CATALOG_GENRE_ADAPTERS, CatalogGenreService } from './catalog/catalog-genre.service';
import { CatalogCacheAdminController } from './catalog/catalog-cache-admin.controller';
import { PageRulesController } from './page-rules/page-rules.controller';
import { SERVED_PAGE_RULES, servePageRules } from './page-rules/served-page-rules';
import { DATABASE_CLIENT } from './database/database.token';
import { DEFAULT_LIST_SYNC_OPTIONS, type ListSyncOptions } from './list-sync/list-sync-options';
import { ListSyncModule } from './list-sync/list-sync.module';
import {
  DEFAULT_CATALOG_MATCH_OPTIONS,
  type CatalogMatchOptions,
} from './catalog-match/catalog-match-options';
import { CatalogMatchModule } from './catalog-match/catalog-match.module';
import {
  DEFAULT_CATALOG_REFRESH_OPTIONS,
  type CatalogRefreshOptions,
} from './catalog-refresh/catalog-refresh-options';
import { CatalogRefreshModule } from './catalog-refresh/catalog-refresh.module';
import type { PrismaClient } from './generated/prisma/client';
import { CatalogShikimoriModule } from './catalog-shikimori/catalog-shikimori.module';
import {
  DEFAULT_CATALOG_SHIKIMORI_OPTIONS,
  type CatalogShikimoriOptions,
} from './catalog-shikimori/catalog-shikimori-options';
import { MarkQueueModule } from './mark-queue/mark-queue.module';
import { DEFAULT_MARK_QUEUE_OPTIONS, type MarkQueueOptions } from './mark-queue/mark-queue-options';
import { MarkSessionsModule } from './mark-sessions/mark-sessions.module';
import { MarkDecisionsModule } from './mark-decisions/mark-decisions.module';

/** Configures the modules of the catalog import features. Absent options keep the defaults. */
export interface CatalogModuleOptions {
  import?: CatalogImportOptions;
  poster?: CatalogPosterOptions;
  enrichment?: CatalogEnrichmentOptions;
  shikimori?: CatalogShikimoriOptions;
  markQueue?: MarkQueueOptions;
}

@Module({})
export class AppModule {
  static configure(
    environment: ApiEnvironment,
    readiness?: DatabaseReadiness,
    google?: GoogleIdentityProvider,
    listSync: ListSyncOptions = DEFAULT_LIST_SYNC_OPTIONS,
    catalogMatch: CatalogMatchOptions = DEFAULT_CATALOG_MATCH_OPTIONS,
    catalogRefresh: CatalogRefreshOptions = DEFAULT_CATALOG_REFRESH_OPTIONS,
    modules: CatalogModuleOptions = {},
  ): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CoreModule.register(environment, google),
        CatalogSearchModule,
        CatalogPosterModule.register(modules.poster ?? DEFAULT_CATALOG_POSTER_OPTIONS),
        CatalogImportModule.register(modules.import ?? DEFAULT_CATALOG_IMPORT_OPTIONS),
        CatalogEnrichmentModule.register(modules.enrichment ?? DEFAULT_CATALOG_ENRICHMENT_OPTIONS),
        MarkQueueModule.register(modules.markQueue ?? DEFAULT_MARK_QUEUE_OPTIONS),
        MarkSessionsModule,
        MarkDecisionsModule,
        CatalogShikimoriModule.register(modules.shikimori ?? DEFAULT_CATALOG_SHIKIMORI_OPTIONS),
        // Nest stops the last import first. These modules stop their polls at once, so they stop
        // before CatalogImportModule, which can wait for its active jobs.
        ListSyncModule.register(listSync),
        CatalogMatchModule.register(catalogMatch),
        CatalogRefreshModule.register(catalogRefresh),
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
        CatalogJobsAdminController,
      ],
      providers: [
        { provide: SERVED_PAGE_RULES, useFactory: () => servePageRules(PAGE_RULES) },
        LibraryInputGuard,
        {
          provide: CATALOG_GENRE_ADAPTERS,
          inject: [DATABASE_CLIENT],
          useFactory: (database: PrismaClient) => tmdbGenreAdapters(environment, database),
        },
        CatalogGenreService,
        CatalogJobsService,
        {
          provide: DATABASE_READINESS,
          useFactory: () => readiness ?? new PostgresReadiness(environment.databaseUrl),
        },
      ],
    };
  }
}
