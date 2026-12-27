import { Module, type DynamicModule } from '@nestjs/common';
import { AUTH_ENVIRONMENT } from '../auth/credentials';
import type { ApiEnvironment } from '../config/environment';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { CatalogPosterAdminController } from './catalog-poster-admin.controller';
import { CatalogPosterAdminService } from './catalog-poster-admin.service';
import type { CatalogPosterOptions } from './catalog-poster-options';
import { CatalogPosterController } from './catalog-poster.controller';
import { CatalogPosterService } from './catalog-poster.service';
import { PosterClientLimitGuard } from './poster-client-limit.guard';
import { PosterFileController } from './poster-file.controller';
import { LibraryMutationService } from '../library/mutation.service';
import { CatalogPosterWorker } from './worker-runner';

/** Stored posters, the resolve route and the poster worker. CoreModule provides the shared services. */
@Module({})
export class CatalogPosterModule {
  static register(options: CatalogPosterOptions): DynamicModule {
    return {
      module: CatalogPosterModule,
      controllers: [CatalogPosterController, CatalogPosterAdminController, PosterFileController],
      providers: [
        PosterClientLimitGuard,
        {
          provide: CatalogPosterAdminService,
          inject: [DATABASE_CLIENT, AUTH_ENVIRONMENT],
          useFactory: (database: PrismaClient, environment: ApiEnvironment) =>
            new CatalogPosterAdminService(database, environment),
        },
        {
          provide: CatalogPosterService,
          inject: [DATABASE_CLIENT, AUTH_ENVIRONMENT],
          useFactory: (database: PrismaClient, environment: ApiEnvironment) =>
            new CatalogPosterService(database, environment, options.fetch),
        },
        {
          provide: CatalogPosterWorker,
          inject: [DATABASE_CLIENT, AUTH_ENVIRONMENT, CatalogPosterService, LibraryMutationService],
          useFactory: (
            database: PrismaClient,
            environment: ApiEnvironment,
            posters: CatalogPosterService,
            mutations: LibraryMutationService,
          ) => new CatalogPosterWorker(database, environment, posters, mutations, options.pollMs),
        },
      ],
    };
  }
}
