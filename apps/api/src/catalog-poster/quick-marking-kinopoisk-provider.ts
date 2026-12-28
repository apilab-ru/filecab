import { QuickMarkingJobKind } from '@filecab/contracts';
import type { Provider } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { AUTH_ENVIRONMENT } from '../auth/credentials';
import { KinopoiskDayBudget } from '../catalog/kinopoisk-day-budget';
import type { ApiEnvironment } from '../config/environment';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { MARK_QUEUE_OPTIONS, type MarkQueueOptions } from '../mark-queue/mark-queue-options';
import { QuickMarkingJobDispatcher } from '../mark-queue/quick-marking-job-dispatcher';
import {
  QUICK_MARKING_JOB_RUNNERS,
  type QuickMarkingJobRunner,
} from '../mark-queue/quick-marking-job-runner';
import { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import {
  QuickMarkingSchedulePeriod,
  QuickMarkingScheduler,
} from '../mark-queue/quick-marking-scheduler';
import { QuickMarkingKinopoiskVoteRunner } from './quick-marking-kinopoisk-runner';

/**
 * Creates the Kinopoisk vote pass with its daily start and adds it to the quick marking runners.
 * The mark queue module does not export its options, so `ModuleRef` reads them.
 */
export const QUICK_MARKING_KINOPOISK_VOTE_PROVIDER: Provider = {
  provide: QuickMarkingKinopoiskVoteRunner,
  inject: [
    QUICK_MARKING_JOB_RUNNERS,
    QuickMarkingJobStore,
    QuickMarkingJobDispatcher,
    DATABASE_CLIENT,
    AUTH_ENVIRONMENT,
    ModuleRef,
  ],
  useFactory: (
    runners: QuickMarkingJobRunner[],
    store: QuickMarkingJobStore,
    dispatcher: QuickMarkingJobDispatcher,
    database: PrismaClient,
    environment: ApiEnvironment,
    modules: ModuleRef,
  ) => {
    const { pollMs } = modules.get<MarkQueueOptions>(MARK_QUEUE_OPTIONS, { strict: false });
    const { enabled, apiKey, dailyRequests } = environment.providers.kinopoisk;
    const scheduler = new QuickMarkingScheduler(
      database,
      store,
      dispatcher,
      {
        job: QuickMarkingJobKind.KinopoiskVotes,
        period: QuickMarkingSchedulePeriod.Day,
        ...environment.catalog.schedule,
        // A start that the runner refuses would fail each day.
        enabled: Boolean(
          environment.catalog.schedule.enabled &&
          enabled &&
          apiKey &&
          new KinopoiskDayBudget(database, dailyRequests).hasVotePart(
            environment.catalog.posters.kinopoiskSharePercent,
          ),
        ),
      },
      pollMs !== null,
    );
    const runner = new QuickMarkingKinopoiskVoteRunner(store, database, environment, scheduler);
    runners.push(runner);

    return runner;
  },
};
