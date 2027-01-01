import { QuickMarkingJobKind } from '@filecab/contracts';
import { Module, type DynamicModule } from '@nestjs/common';
import { AUTH_ENVIRONMENT } from '../auth/credentials';
import type { ApiEnvironment } from '../config/environment';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { CatalogItemsBatchController } from './catalog-items-batch.controller';
import { MARK_QUEUE_OPTIONS, type MarkQueueOptions } from './mark-queue-options';
import { QueueBuildRunner } from './queue-build-runner';
import { QueueBuildStore } from './queue-build-store';
import { QuickMarkingAdminController } from './quick-marking-admin.controller';
import { QuickMarkingJobDispatcher } from './quick-marking-job-dispatcher';
import { QUICK_MARKING_JOB_RUNNERS, type QuickMarkingJobRunner } from './quick-marking-job-runner';
import { QuickMarkingJobStore } from './quick-marking-job-store';
import { QuickMarkingScheduler, QuickMarkingSchedulePeriod } from './quick-marking-scheduler';

/** Injection token of the daily queue build scheduler. */
const QUEUE_BUILD_SCHEDULER = Symbol('QUEUE_BUILD_SCHEDULER');

/**
 * The quick marking base queues: the daily build and `items/batch`. It also runs the quick marking
 * jobs. It is global, so that the module of each runner can inject the store and the runner list.
 */
@Module({})
export class MarkQueueModule {
  static register(options: MarkQueueOptions): DynamicModule {
    return {
      module: MarkQueueModule,
      global: true,
      controllers: [QuickMarkingAdminController, CatalogItemsBatchController],
      providers: [
        { provide: MARK_QUEUE_OPTIONS, useValue: options },
        { provide: QUICK_MARKING_JOB_RUNNERS, useValue: [] },
        {
          provide: QuickMarkingJobStore,
          inject: [DATABASE_CLIENT],
          useFactory: (database: PrismaClient) => new QuickMarkingJobStore(database),
        },
        {
          provide: QuickMarkingJobDispatcher,
          inject: [QuickMarkingJobStore, QUICK_MARKING_JOB_RUNNERS],
          useFactory: (store: QuickMarkingJobStore, runners: QuickMarkingJobRunner[]) =>
            new QuickMarkingJobDispatcher(store, runners, options.pollMs),
        },
        {
          provide: QUEUE_BUILD_SCHEDULER,
          inject: [
            DATABASE_CLIENT,
            QuickMarkingJobStore,
            QuickMarkingJobDispatcher,
            AUTH_ENVIRONMENT,
          ],
          useFactory: (
            database: PrismaClient,
            store: QuickMarkingJobStore,
            dispatcher: QuickMarkingJobDispatcher,
            environment: ApiEnvironment,
          ) =>
            new QuickMarkingScheduler(
              database,
              store,
              dispatcher,
              {
                job: QuickMarkingJobKind.QueueBuild,
                period: QuickMarkingSchedulePeriod.Day,
                ...environment.catalog.schedule,
              },
              options.pollMs !== null,
            ),
        },
        {
          provide: QueueBuildRunner,
          inject: [
            DATABASE_CLIENT,
            QuickMarkingJobStore,
            QUEUE_BUILD_SCHEDULER,
            QUICK_MARKING_JOB_RUNNERS,
          ],
          useFactory: (
            database: PrismaClient,
            store: QuickMarkingJobStore,
            scheduler: QuickMarkingScheduler,
            runners: QuickMarkingJobRunner[],
          ) => {
            const builds = new QueueBuildStore(database, store);
            const runner = new QueueBuildRunner(database, builds, scheduler);
            runners.push(runner);

            return runner;
          },
        },
      ],
      exports: [QuickMarkingJobStore, QUICK_MARKING_JOB_RUNNERS, QuickMarkingJobDispatcher],
    };
  }
}
