import { Category, QuickMarkingJobKind, QuickMarkingOutcome } from '@filecab/contracts';
import { TMDB_MAX_DISCOVER_PAGES, TMDB_PROVIDER, TmdbKind } from '../catalog/tmdb.models';
import type { Prisma } from '../generated/prisma/client';
import type { QuickMarkingJobRunner } from '../mark-queue/quick-marking-job-runner';
import {
  QUICK_MARKING_TMDB_DISABLED_REASON,
  requireTmdbApi,
  type QuickMarkingTmdbContext,
} from './quick-marking-tmdb-context';
import { TMDB_KIND_CATEGORIES } from './models/tmdb-import';
import { updateItemsFromRows } from './tmdb-import-queue';

/** A title without a vote gives no rank, so discover leaves it out. */
const MIN_VOTES = 1;

/** The kind of each category with a vote pass. */
const KINDS_BY_CATEGORY: Readonly<Partial<Record<Category, TmdbKind>>> = {
  [Category.Films]: TmdbKind.Movie,
  [Category.Tv]: TmdbKind.Tv,
};

/** The discover pages of one year, or of one month of a year with too many pages. */
interface VotePeriod {
  kind: TmdbKind;
  year: number;
  from: string;
  to: string;
  /** The last page that was read, or 0. */
  page: number;
}

/** Builds the period of a year, or of the months `first` to `last` of it. */
function period(kind: TmdbKind, year: number, first = 1, last = 12): VotePeriod {
  const lastDay = new Date(Date.UTC(year, last, 0)).getUTCDate();
  const month = (value: number) => String(value).padStart(2, '0');

  return {
    kind,
    year,
    from: `${year}-${month(first)}-01`,
    to: `${year}-${month(last)}-${lastDay}`,
    page: 0,
  };
}

/** Splits a year into its months. */
function months({ kind, year }: VotePeriod): VotePeriod[] {
  return Array.from({ length: 12 }, (_, index) => period(kind, year, index + 1, index + 1));
}

/**
 * The one-time vote pass. It reads the vote counts of the stored titles through discover, year by
 * year, most votes first. A year ends when each of its stored titles has a vote count.
 */
export class QuickMarkingTmdbVotesJob implements QuickMarkingJobRunner {
  readonly job = QuickMarkingJobKind.TmdbVotes;

  constructor(private readonly context: QuickMarkingTmdbContext) {}

  async canStart(): Promise<string | null> {
    return this.context.api ? null : QUICK_MARKING_TMDB_DISABLED_REASON;
  }

  async run(jobId: string, signal: AbortSignal): Promise<void> {
    const api = requireTmdbApi(this.context);
    const { store, database } = this.context;
    const { progress } = await store.position(jobId);
    const saved = (progress as { periods?: VotePeriod[] }).periods;
    let periods = saved ?? (await this.plan());

    while (periods.length && !signal.aborted && (await store.isRunning(jobId))) {
      const [current, ...rest] = periods;

      if (!(await this.hasUncounted(current))) {
        periods = rest;
        await this.save(jobId, periods);
        continue;
      }

      const found = await api.votesPage({
        kind: current.kind,
        from: current.from,
        to: current.to,
        minVotes: MIN_VOTES,
        page: current.page + 1,
      });
      const updated = await updateItemsFromRows(database, found.rows);
      const wholeYear = current.from.endsWith('-01-01') && current.to.endsWith('-12-31');

      if (wholeYear && found.totalPages > TMDB_MAX_DISCOVER_PAGES)
        periods = [...months(current), ...rest];
      else if (
        !found.rows.length ||
        found.page >= Math.min(found.totalPages, TMDB_MAX_DISCOVER_PAGES)
      )
        periods = rest;
      else periods = [{ ...current, page: found.page }, ...rest];

      await store.addCounts(jobId, {
        [QuickMarkingOutcome.Requests]: 1,
        [QuickMarkingOutcome.Updated]: updated,
      });
      await this.save(jobId, periods);
    }
  }

  /** Lists the years of the stored titles without a vote count, newest first. */
  private async plan(): Promise<VotePeriod[]> {
    const rows = await this.context.database.$queryRaw<Array<{ category: Category; year: number }>>`
      SELECT DISTINCT c."category", c."year"
      FROM "CatalogItem" c
      JOIN "CatalogReference" r ON r."catalogId" = c."id" AND r."source" = ${TMDB_PROVIDER}
      WHERE c."tmdbVotes" IS NULL AND c."year" IS NOT NULL AND NOT c."isAnime"
        AND c."category" IN (${Category.Films}, ${Category.Tv})
      ORDER BY c."year" DESC, c."category"`;

    return rows.map(({ category, year }) => period(KINDS_BY_CATEGORY[category]!, year));
  }

  /** Tells whether a stored title of the year still has no vote count. */
  private async hasUncounted({ kind, year }: VotePeriod): Promise<boolean> {
    const title = await this.context.database.catalogItem.findFirst({
      where: {
        category: TMDB_KIND_CATEGORIES[kind],
        year,
        tmdbVotes: null,
        isAnime: false,
        references: { some: { source: TMDB_PROVIDER } },
      },
      select: { id: true },
    });

    return title !== null;
  }

  /** Saves the periods that are left. */
  private save(jobId: string, periods: VotePeriod[]): Promise<void> {
    return this.context.store.savePosition(jobId, {
      cursor: null,
      progress: { periods } as unknown as Prisma.JsonValue,
    });
  }
}
