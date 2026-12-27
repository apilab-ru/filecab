import { CatalogImportJobKind, CatalogImportJobState } from '@filecab/contracts';
import type { CatalogIdentityService } from '../catalog/catalog-identity.service';
import { TMDB_PROVIDER, TmdbKind } from '../catalog/tmdb.models';
import { createTmdbAdapter } from '../catalog/tmdb.registration';
import type { ApiEnvironment } from '../config/environment';
import type { PrismaClient } from '../generated/prisma/client';
import type {
  ImportJobActive,
  ImportJobContext,
  ImportPosition,
  ImportSource,
  ImportStep,
} from './model-import-source';
import type { TmdbImportApi, TmdbJobPlan } from './models/tmdb-import';
import { TmdbDailyUpdate } from './tmdb-daily-update';
import { TmdbDiscovery } from './tmdb-discovery';
import { TmdbFirstScan } from './tmdb-first-scan';
import { TmdbImportQueue } from './tmdb-import-queue';
import { TmdbTitleReader } from './tmdb-title-reader';

/** The services of the TMDB import source. */
export interface TmdbImportSourceOptions {
  environment: ApiEnvironment;
  database: PrismaClient;
  identity: CatalogIdentityService;
  /** Replaces the TMDB adapter in tests. */
  api?: TmdbImportApi;
}

/** Builds the plan of each job kind. A kind without a plan never starts. */
function createPlans(
  { environment, database }: TmdbImportSourceOptions,
  api: TmdbImportApi,
): Partial<Record<CatalogImportJobKind, TmdbJobPlan>> {
  const {
    requestsPerSecond: perSecond,
    importMaxMovies,
    importMaxTv,
    importDailyTitles,
  } = environment.providers.tmdb;
  const queue = new TmdbImportQueue(database);
  const discovery = new TmdbDiscovery(database, api, queue, perSecond);
  const reader = new TmdbTitleReader(database, api, queue, perSecond);

  return {
    [CatalogImportJobKind.Full]: new TmdbFirstScan(queue, discovery, reader, {
      titles: { [TmdbKind.Movie]: importMaxMovies, [TmdbKind.Tv]: importMaxTv },
      perSecond,
    }),
    [CatalogImportJobKind.DailyUpdate]: new TmdbDailyUpdate(
      database,
      api,
      queue,
      discovery,
      reader,
      { dailyTitles: importDailyTitles, perSecond },
    ),
  };
}

/**
 * Imports films and series from TMDB. Each job kind has a plan. The schedule starts the daily
 * update only when TMDB is on and the first scan is complete.
 */
export class TmdbImportSource implements ImportSource {
  readonly provider = TMDB_PROVIDER;

  private readonly database: PrismaClient;
  /** Null when TMDB is off. */
  private readonly plans: Partial<Record<CatalogImportJobKind, TmdbJobPlan>> | null;

  constructor(options: TmdbImportSourceOptions) {
    const api = options.api ?? createTmdbAdapter(options);
    this.database = options.database;
    this.plans = api ? createPlans(options, api) : null;
  }

  available(): boolean {
    return this.plans !== null;
  }

  async scheduledKind(): Promise<CatalogImportJobKind | null> {
    if (!this.plans) return null;

    const firstScan = await this.database.catalogImportJob.findFirst({
      where: {
        provider: TMDB_PROVIDER,
        kind: CatalogImportJobKind.Full,
        state: CatalogImportJobState.Succeeded,
      },
      select: { id: true },
    });

    return firstScan ? CatalogImportJobKind.DailyUpdate : null;
  }

  async start(kind: CatalogImportJobKind): Promise<ImportPosition> {
    return this.plan(kind).start();
  }

  async step(
    job: ImportJobContext,
    signal: AbortSignal,
    active: ImportJobActive,
  ): Promise<ImportStep> {
    return this.plan(job.kind).step(job, signal, active);
  }

  private plan(kind: CatalogImportJobKind): TmdbJobPlan {
    const plan = this.plans?.[kind];

    if (!plan) throw new Error(`TMDB has no import job of the kind ${kind}`);

    return plan;
  }
}
