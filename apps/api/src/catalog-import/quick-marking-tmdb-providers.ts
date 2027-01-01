import type { Provider, Type } from '@nestjs/common';
import { AUTH_ENVIRONMENT } from '../auth/credentials';
import { CatalogIdentityService } from '../catalog/catalog-identity.service';
import { createTmdbAdapter } from '../catalog/tmdb.registration';
import type { ApiEnvironment } from '../config/environment';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import {
  QUICK_MARKING_JOB_RUNNERS,
  type QuickMarkingJobRunner,
} from '../mark-queue/quick-marking-job-runner';
import { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import { QuickMarkingTmdbBefore1980Job } from './quick-marking-tmdb-before-1980';
import type { QuickMarkingTmdbContext } from './quick-marking-tmdb-context';
import { QuickMarkingTmdbDetailsJob } from './quick-marking-tmdb-details';
import { QuickMarkingTmdbVotesJob } from './quick-marking-tmdb-votes';

/** Builds the provider of one runner, which adds itself to the runner list. */
function runnerProvider(
  runner: Type<QuickMarkingJobRunner> &
    (new (context: QuickMarkingTmdbContext) => QuickMarkingJobRunner),
): Provider {
  return {
    provide: runner,
    inject: [
      QUICK_MARKING_JOB_RUNNERS,
      QuickMarkingJobStore,
      AUTH_ENVIRONMENT,
      DATABASE_CLIENT,
      CatalogIdentityService,
    ],
    useFactory: (
      runners: QuickMarkingJobRunner[],
      store: QuickMarkingJobStore,
      environment: ApiEnvironment,
      database: PrismaClient,
      identity: CatalogIdentityService,
    ) => {
      const job = new runner({
        store,
        database,
        api: createTmdbAdapter({ environment, identity, database }),
        perSecond: environment.providers.tmdb.requestsPerSecond,
      });
      runners.push(job);

      return job;
    },
  };
}

/** The TMDB quick marking runners, for the providers of CatalogImportModule. */
export const QUICK_MARKING_TMDB_JOB_PROVIDERS: Provider[] = [
  QuickMarkingTmdbVotesJob,
  QuickMarkingTmdbDetailsJob,
  QuickMarkingTmdbBefore1980Job,
].map(runnerProvider);
