import { Module, type DynamicModule } from '@nestjs/common';
import { AUTH_ENVIRONMENT } from '../auth/credentials';
import { CatalogIdentityService } from '../catalog/catalog-identity.service';
import type { ApiEnvironment } from '../config/environment';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { LibraryMutationService } from '../library/mutation.service';
import { CatalogImportAdminController } from './catalog-import-admin.controller';
import { CATALOG_IMPORT_SOURCES, type CatalogImportOptions } from './catalog-import-options';
import { CatalogImportRunner } from './catalog-import-runner';
import { CatalogImportScheduler } from './catalog-import-scheduler';
import { CatalogImportService } from './catalog-import.service';
import type { ImportSource } from './model-import-source';
import { SmotretImportSource } from './smotret-import-source';
import { TmdbImportSource } from './tmdb-import-source';
import { QUICK_MARKING_TMDB_JOB_PROVIDERS } from './quick-marking-tmdb-providers';

/** Catalog import jobs and the daily job scheduler. CoreModule provides the shared services. */
@Module({})
export class CatalogImportModule {
  static register(options: CatalogImportOptions): DynamicModule {
    return {
      module: CatalogImportModule,
      controllers: [CatalogImportAdminController],
      providers: [
        ...QUICK_MARKING_TMDB_JOB_PROVIDERS,
        {
          provide: CATALOG_IMPORT_SOURCES,
          inject: [
            AUTH_ENVIRONMENT,
            DATABASE_CLIENT,
            CatalogIdentityService,
            LibraryMutationService,
          ],
          useFactory: (
            environment: ApiEnvironment,
            database: PrismaClient,
            identity: CatalogIdentityService,
            mutations: LibraryMutationService,
          ): ImportSource[] =>
            options.sources ?? [
              new TmdbImportSource({ environment, database, identity }),
              new SmotretImportSource({ environment, database, identity, mutations }),
            ],
        },
        {
          provide: CatalogImportRunner,
          inject: [DATABASE_CLIENT, CATALOG_IMPORT_SOURCES],
          useFactory: (database: PrismaClient, sources: ImportSource[]) =>
            new CatalogImportRunner(database, sources, options.pollMs),
        },
        {
          provide: CatalogImportScheduler,
          inject: [DATABASE_CLIENT, CATALOG_IMPORT_SOURCES, AUTH_ENVIRONMENT],
          useFactory: (
            database: PrismaClient,
            sources: ImportSource[],
            environment: ApiEnvironment,
          ) =>
            new CatalogImportScheduler(
              database,
              sources,
              environment.catalog.schedule,
              options.pollMs !== null,
            ),
        },
        {
          provide: CatalogImportService,
          inject: [DATABASE_CLIENT, CatalogImportRunner, CatalogImportScheduler],
          useFactory: (
            database: PrismaClient,
            runner: CatalogImportRunner,
            scheduler: CatalogImportScheduler,
          ) => new CatalogImportService(database, runner, scheduler),
        },
      ],
    };
  }
}
