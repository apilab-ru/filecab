import { Module, type DynamicModule } from '@nestjs/common';
import { AUTH_ENVIRONMENT } from '../auth/credentials';
import type { ApiEnvironment } from '../config/environment';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { LibraryMutationService } from '../library/mutation.service';
import { CatalogEnrichmentAdminController } from './catalog-enrichment-admin.controller';
import type { CatalogEnrichmentOptions } from './catalog-enrichment-options';
import { CatalogEnrichmentRunner } from './catalog-enrichment-runner';
import { WikidataClient } from './wikidata-client';
import { WikipediaClient } from './wikipedia-client';

/** English anime description jobs. CoreModule provides the shared services. */
@Module({})
export class CatalogEnrichmentModule {
  static register(options: CatalogEnrichmentOptions): DynamicModule {
    return {
      module: CatalogEnrichmentModule,
      controllers: [CatalogEnrichmentAdminController],
      providers: [
        {
          provide: CatalogEnrichmentRunner,
          inject: [DATABASE_CLIENT, AUTH_ENVIRONMENT, LibraryMutationService],
          useFactory: (
            database: PrismaClient,
            environment: ApiEnvironment,
            mutations: LibraryMutationService,
          ) =>
            new CatalogEnrichmentRunner(
              database,
              new WikidataClient(environment.catalog.budgets),
              new WikipediaClient(environment.catalog.budgets),
              mutations,
              options.pollMs,
            ),
        },
      ],
    };
  }
}
