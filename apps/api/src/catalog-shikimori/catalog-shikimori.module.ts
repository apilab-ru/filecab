import { Module, type DynamicModule } from '@nestjs/common';
import { AUTH_ENVIRONMENT } from '../auth/credentials';
import type { ApiEnvironment } from '../config/environment';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { LibraryMutationService } from '../library/mutation.service';
import {
  ProviderRateLimiter,
  SHIKIMORI_CATALOG_RATE_SHARE,
  SHIKIMORI_PROVIDER_RATE,
} from '../list-sync/provider-rate-limiter';
import {
  QUICK_MARKING_JOB_RUNNERS,
  type QuickMarkingJobRunner,
} from '../mark-queue/quick-marking-job-runner';
import { QuickMarkingJobDispatcher } from '../mark-queue/quick-marking-job-dispatcher';
import { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import {
  CATALOG_SHIKIMORI_OPTIONS,
  type CatalogShikimoriOptions,
} from './catalog-shikimori-options';
import { ShikimoriGraphqlClient } from './shikimori-catalog.client';
import { ShikimoriCatalogRunner } from './shikimori-catalog-runner';
import { ShikimoriCatalogScheduler } from './shikimori-catalog-scheduler';
import { ShikimoriCatalogStore } from './shikimori-catalog-store';

/**
 * The quick marking Shikimori catalog job. CoreModule provides the shared services, and
 * MarkQueueModule runs the job.
 */
@Module({})
export class CatalogShikimoriModule {
  static register(options: CatalogShikimoriOptions): DynamicModule {
    return {
      module: CatalogShikimoriModule,
      providers: [
        { provide: CATALOG_SHIKIMORI_OPTIONS, useValue: options },
        {
          provide: ShikimoriCatalogScheduler,
          inject: [
            DATABASE_CLIENT,
            QuickMarkingJobStore,
            QuickMarkingJobDispatcher,
            AUTH_ENVIRONMENT,
          ],
          useFactory: (
            database: PrismaClient,
            jobs: QuickMarkingJobStore,
            dispatcher: QuickMarkingJobDispatcher,
            environment: ApiEnvironment,
          ) =>
            new ShikimoriCatalogScheduler(
              database,
              jobs,
              dispatcher,
              // A start that the runner refuses would fail each week.
              Boolean(
                environment.catalog.schedule.enabled && environment.providers.shikimori.userAgent,
              ),
              options.pollMs !== null,
            ),
        },
        {
          provide: ShikimoriCatalogRunner,
          inject: [
            QUICK_MARKING_JOB_RUNNERS,
            QuickMarkingJobStore,
            DATABASE_CLIENT,
            AUTH_ENVIRONMENT,
            ShikimoriCatalogScheduler,
            LibraryMutationService,
          ],
          useFactory: (
            runners: QuickMarkingJobRunner[],
            jobs: QuickMarkingJobStore,
            database: PrismaClient,
            environment: ApiEnvironment,
            scheduler: ShikimoriCatalogScheduler,
            mutations: LibraryMutationService,
          ) => {
            const { origin, userAgent } = environment.providers.shikimori;
            const client = userAgent
              ? new ShikimoriGraphqlClient(
                  origin,
                  userAgent,
                  new ProviderRateLimiter(
                    database,
                    'shikimori',
                    SHIKIMORI_PROVIDER_RATE,
                    SHIKIMORI_CATALOG_RATE_SHARE,
                  ),
                )
              : null;
            const runner = new ShikimoriCatalogRunner(
              jobs,
              new ShikimoriCatalogStore(database),
              mutations,
              client,
              scheduler,
            );
            runners.push(runner);

            return runner;
          },
        },
      ],
    };
  }
}
