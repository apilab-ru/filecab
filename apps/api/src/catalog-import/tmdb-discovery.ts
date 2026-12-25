import {
  TMDB_MAX_DISCOVER_PAGES,
  type TmdbDiscoverPage,
  type TmdbDiscoverRow,
  type TmdbKind,
} from '../catalog/tmdb.models';
import type { PrismaClient } from '../generated/prisma/client';
import {
  TMDB_KIND_CATEGORIES,
  type TmdbDiscoverReach,
  type TmdbDiscoverStream,
  type TmdbImportApi,
} from './models/tmdb-import';
import type { TmdbImportQueue } from './tmdb-import-queue';
import { runPaced } from './tmdb-paced';

/** The oldest year of the import. */
const FIRST_YEAR = 1980;

const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

/** Names the discover position of a kind in `CatalogSyncState`. */
function positionKey(kind: TmdbKind): string {
  return `tmdb-discover:${kind}`;
}

/** Builds the unread position of a year. */
function yearStream(year: number): TmdbDiscoverStream {
  return { year, page: 0, popularity: null, done: false };
}

/**
 * Returns the position after a read page. A year with too many pages becomes 12 months. A month
 * starts with the popularity of the year page, because that page has all more popular titles.
 */
function advance(stream: TmdbDiscoverStream, page: TmdbDiscoverPage): TmdbDiscoverStream[] {
  const popularity = Math.min(
    stream.popularity ?? Infinity,
    page.rows.at(-1)?.popularity ?? stream.popularity ?? 0,
  );

  if (stream.month === undefined && page.totalPages > TMDB_MAX_DISCOVER_PAGES)
    return MONTHS.map((month) => ({
      year: stream.year,
      month,
      page: 0,
      popularity,
      done: false,
    }));

  const lastPage = Math.min(page.totalPages, TMDB_MAX_DISCOVER_PAGES);

  return [
    {
      ...stream,
      page: page.page,
      popularity,
      done: !page.rows.length || page.page >= lastPage,
    },
  ];
}

/**
 * Reads the discover pages of all years into the queue, in the order of popularity over all years.
 *
 * Each year is a list with the most popular titles first. So a year cannot have an unread title
 * above the popularity of its last read title. The next page is always from the year with the
 * highest such value. When the queue has enough titles above the highest value of all years, no
 * unread page can contain a more popular title. Recent years get more pages only because they
 * have more popular titles.
 *
 * The position outlives a job: the next job continues with the next pages.
 */
export class TmdbDiscovery {
  constructor(
    private readonly database: PrismaClient,
    private readonly api: TmdbImportApi,
    private readonly queue: TmdbImportQueue,
    private readonly perSecond: number,
  ) {}

  /** Tells how far discover read a kind. */
  async reach(kind: TmdbKind): Promise<TmdbDiscoverReach> {
    const open = (await this.streams(kind)).filter((stream) => !stream.done);
    const unknown = open.some((stream) => stream.popularity === null);

    return {
      complete: unknown ? null : Math.max(0, ...open.map((stream) => stream.popularity ?? 0)),
      exhausted: !open.length,
    };
  }

  /**
   * Reads the next page of the years with the most popular unread titles, at most `perSecond`
   * pages. It saves the good pages also when it then throws the error of a failed page.
   */
  async read(kind: TmdbKind, signal: AbortSignal): Promise<void> {
    const streams = await this.streams(kind);
    const next = streams
      .filter((stream) => !stream.done)
      .sort(
        (first, second) => (second.popularity ?? Infinity) - (first.popularity ?? Infinity) || 0,
      )
      .slice(0, this.perSecond);
    const advanced = new Map<TmdbDiscoverStream, TmdbDiscoverStream[]>();
    const rows: TmdbDiscoverRow[] = [];

    const failure = await runPaced(next, { perSecond: this.perSecond, signal }, async (stream) => {
      const { year, month } = stream;
      const page = await this.api.discoverPage({ kind, year, month, page: stream.page + 1 });
      advanced.set(stream, advance(stream, page));
      rows.push(...page.rows);
    });

    if (advanced.size)
      await this.save(
        kind,
        streams.flatMap((stream) => advanced.get(stream) ?? [stream]),
        rows,
      );

    if (failure) throw failure.error;
  }

  /** Returns the stored position of a kind, with the years that it does not have yet. */
  private async streams(kind: TmdbKind): Promise<TmdbDiscoverStream[]> {
    const [{ year }] = await this.database.$queryRaw<[{ year: number }]>`
      SELECT EXTRACT(YEAR FROM now() AT TIME ZONE 'UTC')::int AS "year"`;
    const state = await this.database.catalogSyncState.findUnique({
      where: { key: positionKey(kind) },
    });
    const stored = (state?.data as { streams?: TmdbDiscoverStream[] } | undefined)?.streams ?? [];
    const known = new Set(stored.map((stream) => stream.year));
    const years = Array.from({ length: year - FIRST_YEAR + 1 }, (_, index) => year - index);

    return [...years.filter((item) => !known.has(item)).map(yearStream), ...stored];
  }

  /** Saves the titles and the position together, so that a restart loses no page. */
  private async save(
    kind: TmdbKind,
    streams: TmdbDiscoverStream[],
    rows: TmdbDiscoverRow[],
  ): Promise<void> {
    const data = JSON.stringify({ streams });

    await this.database.$transaction(async (transaction) => {
      await this.queue.add(transaction, TMDB_KIND_CATEGORIES[kind], rows);
      await transaction.$executeRaw`
        INSERT INTO "CatalogSyncState" ("key", "lastRunAt", "data", "updatedAt")
        VALUES (${positionKey(kind)}, now(), ${data}::jsonb, now())
        ON CONFLICT ("key") DO UPDATE
        SET "lastRunAt" = now(), "data" = EXCLUDED."data", "updatedAt" = now()`;
    });
  }
}
