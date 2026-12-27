import type {
  CatalogKinopoiskBudget,
  CatalogKinopoiskDay,
  CatalogPosterAdminStatus,
  CatalogPosterFileCounts,
  CatalogProviderPause,
} from '@filecab/contracts';
import { KINOPOISK_CURRENT_BUDGET_RESET_AT } from '../catalog/kinopoisk-day-budget';
import { TMDB_PROVIDER } from '../catalog/tmdb.models';
import { isoTime } from '../catalog-import/import-job-store';
import type { ApiEnvironment } from '../config/environment';
import { Prisma, type PrismaClient } from '../generated/prisma/client';
import { CatalogPosterOrigin, CatalogPosterState } from './models/catalog-poster';
import { DOWNLOAD_PAUSE } from './poster-pause';
import { PosterStore } from './poster-store';
import { LOOKUP_PAUSE, nextPosterRunAt, POSTER_RUN_JOB } from './worker-runner';

/** The number of budget days in the history, with the current one. */
const BUDGET_DAYS = 30;

/**
 * The `ProviderPause` rows that are cooldowns of an upstream provider. The other rows are
 * leases, waits and warning limits of the jobs.
 */
const UPSTREAM_PAUSES = [TMDB_PROVIDER, DOWNLOAD_PAUSE, LOOKUP_PAUSE];

/** A budget row with its reset time as epoch milliseconds of the database. */
type BudgetRow = Omit<CatalogKinopoiskBudget, 'resetAt'> & { resetAt: number };

/** The columns of a budget row. SQL reads the times, because SQL writes them. */
const BUDGET_COLUMNS = Prisma.sql`"requestsLimit", "requestsUsed", "posterRequests", "exhausted",
  (EXTRACT(EPOCH FROM "resetAt") * 1000)::float8 AS "resetAt"`;

/** Converts a budget row to its response value. */
function budget(row: BudgetRow): CatalogKinopoiskBudget {
  return { ...row, resetAt: isoTime(row.resetAt)! };
}

/** Reads the state of the poster worker and the poster store. Sends no provider requests. */
export class CatalogPosterAdminService {
  constructor(
    private readonly database: PrismaClient,
    private readonly environment: ApiEnvironment,
  ) {}

  /** Collects the store, worker, budget and pause values. */
  async status(): Promise<CatalogPosterAdminStatus> {
    const { directory, maxBytes } = this.environment.catalog.posters;
    // The size comes from the database only, so it is also known without a directory.
    const store = new PosterStore(this.database, directory ?? '', maxBytes);
    const [size, files, lastRunAt, nextRunAt, kinopoiskToday, kinopoiskDays, pauses] =
      await Promise.all([
        store.size(),
        this.files(),
        this.lastRunAt(),
        this.nextRunAt(),
        this.kinopoiskToday(),
        this.kinopoiskDays(),
        this.pauses(),
      ]);

    return {
      schemaVersion: 1,
      store: size,
      files,
      lastRunAt,
      nextRunAt,
      kinopoiskToday,
      kinopoiskDays,
      pauses,
    };
  }

  /** Counts the poster rows by state, origin and pin. */
  private async files(): Promise<CatalogPosterFileCounts> {
    const groups = await this.database.catalogPoster.groupBy({
      by: ['state', 'origin', 'pinned'],
      _count: true,
    });
    const count = (matches: (group: (typeof groups)[number]) => boolean) =>
      groups.filter(matches).reduce((sum, group) => sum + group._count, 0);

    return {
      states: {
        downloading: count((group) => group.state === CatalogPosterState.Downloading),
        stored: count((group) => group.state === CatalogPosterState.Stored),
      },
      origins: {
        worker: count((group) => group.origin === CatalogPosterOrigin.Worker),
        resolve: count((group) => group.origin === CatalogPosterOrigin.Resolve),
      },
      pinned: count((group) => group.pinned),
    };
  }

  /** Reads the last start of the poster worker. */
  private async lastRunAt(): Promise<string | null> {
    const [row] = await this.database.$queryRaw<[{ startedAt: number | null }]>`
      SELECT (EXTRACT(EPOCH FROM max("startedAt")) * 1000)::float8 AS "startedAt"
      FROM "CatalogScheduledRun" WHERE "job" = ${POSTER_RUN_JOB}`;

    return isoTime(row.startedAt);
  }

  /** Returns the next daily start, or null when the worker does not run here. */
  private async nextRunAt(): Promise<string | null> {
    const { schedule, posters } = this.environment.catalog;

    if (!schedule.enabled || !posters.directory || !this.environment.providers.tmdb.enabled)
      return null;

    return isoTime(await nextPosterRunAt(this.database));
  }

  /** Reads the budget of the current day. */
  private async kinopoiskToday(): Promise<CatalogKinopoiskBudget | null> {
    const [row] = await this.database.$queryRaw<BudgetRow[]>`
      SELECT ${BUDGET_COLUMNS} FROM "KinopoiskDayBudget" WHERE "resetAt" = ${KINOPOISK_CURRENT_BUDGET_RESET_AT}`;

    return row ? budget(row) : null;
  }

  /** Reads the budgets of the last days, oldest first. */
  private async kinopoiskDays(): Promise<CatalogKinopoiskDay[]> {
    const rows = await this.database.$queryRaw<BudgetRow[]>`
      SELECT ${BUDGET_COLUMNS} FROM "KinopoiskDayBudget"
      WHERE "resetAt" > now() - ${BUDGET_DAYS - 1}::int * interval '24 hours'
      ORDER BY "KinopoiskDayBudget"."resetAt"`;

    return rows.map((row) => {
      const value = budget(row);

      return { ...value, date: value.resetAt.slice(0, 10) };
    });
  }

  /** Reads the upstream provider pauses that have not ended. */
  private async pauses(): Promise<CatalogProviderPause[]> {
    const rows = await this.database.$queryRaw<Array<{ provider: string; pausedUntil: number }>>`
      SELECT "provider",
        (EXTRACT(EPOCH FROM "pausedUntil") * 1000)::float8 AS "pausedUntil"
      FROM "ProviderPause" WHERE "ProviderPause"."pausedUntil" > clock_timestamp()
        AND "provider" IN (${Prisma.join(UPSTREAM_PAUSES)})
      ORDER BY "provider"`;

    return rows.map(({ provider, pausedUntil }) => ({
      provider,
      pausedUntil: isoTime(pausedUntil)!,
    }));
  }
}
