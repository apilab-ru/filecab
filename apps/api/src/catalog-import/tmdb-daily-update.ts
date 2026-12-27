import { CatalogImportPhase } from '@filecab/contracts';
import { TmdbKind, type TmdbDiscoverRow } from '../catalog/tmdb.models';
import type { PrismaClient } from '../generated/prisma/client';
import {
  ImportStepResult,
  type ImportJobActive,
  type ImportJobContext,
  type ImportPosition,
  type ImportStep,
} from './model-import-source';
import {
  TMDB_KIND_CATEGORIES,
  TmdbAgeStage,
  type TmdbChangesPosition,
  type TmdbDailyProgress,
  type TmdbImportApi,
  type TmdbJobPlan,
} from './models/tmdb-import';
import { ageStart, TmdbDailyQueries } from './tmdb-daily-queries';
import type { TmdbDiscovery } from './tmdb-discovery';
import type { TmdbImportQueue } from './tmdb-import-queue';
import { runPaced } from './tmdb-paced';
import type { TmdbTitleReader } from './tmdb-title-reader';

const KINDS = Object.values(TmdbKind);

const AGE_STAGES = Object.values(TmdbAgeStage);

/** One detail step reads the titles of about 10 seconds. Then the runner saves the counts. */
const STEP_SECONDS = 10;

/**
 * The discover pages of the new-titles phase for the current and the previous year, 20 titles
 * each, most popular first. A release that people look for is among these. All titles of the
 * phase are read outside the growth number, so the pages limit them. The growth brings the less
 * popular ones. The previous year gets fewer pages, because it gets few new titles.
 */
const NEW_TITLE_PAGES = [25, 10];

/** The growth takes this many films for each series. */
const FILMS_PER_SERIES = 3;

/** The growth reads more discover pages when the queue has titles for fewer days. */
const QUEUE_DAYS = 7;

/** The numbers that control the daily update. */
export interface TmdbDailyLimits {
  /** The titles that the growth adds each day. */
  dailyTitles: number;
  perSecond: number;
}

/** Splits a number of titles into three films for each series. */
function share(titles: number): Record<TmdbKind, number> {
  const series = Math.max(1, Math.floor(titles / (FILMS_PER_SERIES + 1)));

  return { [TmdbKind.Movie]: titles - series, [TmdbKind.Tv]: series };
}

/** Builds a step that continues in a phase. */
function proceed(phase: CatalogImportPhase, progress: TmdbDailyProgress): ImportStep {
  return { phase, cursor: null, progress, result: ImportStepResult.Continue };
}

/**
 * The daily TMDB update: the changes since the last run, the new titles of the current and the
 * previous year, the age rule and the growth. A step either plans a batch of titles or reads the
 * planned batch, so a restart reads the same titles again.
 */
export class TmdbDailyUpdate implements TmdbJobPlan {
  private readonly queries: TmdbDailyQueries;

  constructor(
    private readonly database: PrismaClient,
    private readonly api: TmdbImportApi,
    private readonly queue: TmdbImportQueue,
    private readonly discovery: TmdbDiscovery,
    private readonly reader: TmdbTitleReader,
    private readonly limits: TmdbDailyLimits,
  ) {
    this.queries = new TmdbDailyQueries(database);
  }

  async start(): Promise<ImportPosition> {
    return { phase: CatalogImportPhase.Changes, cursor: null, progress: {} };
  }

  async step(
    job: ImportJobContext,
    signal: AbortSignal,
    active: ImportJobActive,
  ): Promise<ImportStep> {
    const progress = job.progress as TmdbDailyProgress;

    if (progress.batch?.length) return this.readStep(job, progress, signal, active);

    if (job.phase === CatalogImportPhase.NewTitles) return this.newTitlesStep(progress, signal);

    if (job.phase === CatalogImportPhase.Age) return this.ageStep(progress);

    if (job.phase === CatalogImportPhase.Growth) return this.growthStep(progress, signal);

    return this.changesStep(progress, signal);
  }

  /** Reads the planned titles. The unfinished ones stay planned. */
  private async readStep(
    { jobId, phase }: ImportJobContext,
    progress: TmdbDailyProgress,
    signal: AbortSignal,
    active: ImportJobActive,
  ): Promise<ImportStep> {
    const ids = progress.batch ?? [];
    const { counts, entries, unfinished } = await this.reader.read(jobId, ids, signal, active);
    const next: TmdbDailyProgress = { ...progress, batch: unfinished };

    if (phase === CatalogImportPhase.Growth && !progress.releases) {
      const left = new Set(unfinished);
      const finished = ids.filter((id) => !left.has(id));
      next.added = { ...progress.added };

      for (const kind of KINDS)
        next.added[kind] =
          (next.added[kind] ?? 0) +
          (await this.queue.countImportedOf(TMDB_KIND_CATEGORIES[kind], finished));
    }

    return { ...proceed(phase!, next), counts, entries };
  }

  /** Lists the changed titles of the catalog, then plans them in batches. */
  private async changesStep(progress: TmdbDailyProgress, signal: AbortSignal): Promise<ImportStep> {
    const changes = progress.changes;

    if (!changes) {
      const window = await this.queries.startChanges();

      return proceed(CatalogImportPhase.Changes, {
        changes: { ...window, kind: 0, page: 0, totalPages: null, listed: false, offset: 0 },
      });
    }

    if (!changes.listed)
      return proceed(CatalogImportPhase.Changes, {
        changes: await this.listChanges(changes, signal),
      });

    const batch = await this.queries.changed(changes.offset, this.batchSize());

    if (!batch.length) {
      await this.queries.finishChanges(changes.startedAt);

      return proceed(CatalogImportPhase.NewTitles, {});
    }

    return proceed(CatalogImportPhase.Changes, {
      batch,
      changes: { ...changes, offset: changes.offset + batch.length },
    });
  }

  /** Reads the next changes pages. After the last page, it puts the IDs in refresh order. */
  private async listChanges(
    changes: TmdbChangesPosition,
    signal: AbortSignal,
  ): Promise<TmdbChangesPosition> {
    const kind = KINDS[changes.kind];

    if (!kind) {
      await this.queries.orderChanged();

      return { ...changes, listed: true };
    }

    const { perSecond } = this.limits;
    const last = Math.min(changes.totalPages ?? 1, changes.page + perSecond);
    const pages = Array.from({ length: last - changes.page }, (_, i) => changes.page + i + 1);
    const ids: string[] = [];
    let read = 0;
    let totalPages = changes.totalPages ?? 0;

    const failure = await runPaced(pages, { perSecond, signal }, async (page) => {
      const found = await this.api.changesPage({
        kind,
        startDate: changes.from,
        endDate: changes.to,
        page,
      });
      ids.push(...found.ids);
      totalPages = found.totalPages;
      read += 1;
    });

    if (failure) throw failure.error;

    if (read < pages.length) return changes;

    await this.queries.addChanged(ids);

    if (last < totalPages) return { ...changes, page: last, totalPages };

    return { ...changes, kind: changes.kind + 1, page: 0, totalPages: null };
  }

  /** Adds the popular titles of the current and the previous year to the queue. */
  private async newTitlesStep(
    progress: TmdbDailyProgress,
    signal: AbortSignal,
  ): Promise<ImportStep> {
    const years = await this.queries.recentYears();
    const queries = KINDS.flatMap((kind) =>
      years.flatMap((year, index) =>
        Array.from({ length: NEW_TITLE_PAGES[index] }, (_, i) => ({ kind, year, page: i + 1 })),
      ),
    );
    const rows: Record<TmdbKind, TmdbDiscoverRow[]> = {
      [TmdbKind.Movie]: [],
      [TmdbKind.Tv]: [],
    };
    let read = 0;

    const failure = await runPaced(
      queries,
      { perSecond: this.limits.perSecond, signal },
      async (query) => {
        rows[query.kind].push(...(await this.api.discoverPage(query)).rows);
        read += 1;
      },
    );

    await this.database.$transaction(async (transaction) => {
      for (const kind of KINDS)
        await this.queue.add(transaction, TMDB_KIND_CATEGORIES[kind], rows[kind], true);
    });

    if (failure) throw failure.error;

    return proceed(
      read < queries.length ? CatalogImportPhase.NewTitles : CatalogImportPhase.Age,
      progress,
    );
  }

  /** Plans the next items whose TMDB record is due. The position passes a failing item. */
  private async ageStep(progress: TmdbDailyProgress): Promise<ImportStep> {
    const position = progress.age ?? ageStart(TmdbAgeStage.Library);
    const titles = await this.queries.dueTitles(position, this.batchSize());
    const last = titles.at(-1);

    if (!last) {
      const stage = AGE_STAGES[AGE_STAGES.indexOf(position.stage) + 1];

      return stage
        ? proceed(CatalogImportPhase.Age, { age: ageStart(stage) })
        : proceed(CatalogImportPhase.Growth, {});
    }

    return proceed(CatalogImportPhase.Age, {
      batch: [...new Set(titles.map((title) => title.externalId))],
      age: {
        stage: position.stage,
        after: last.catalogId,
        afterTime: position.stage === TmdbAgeStage.Old ? last.fetchedAt : null,
      },
    });
  }

  /**
   * Plans the new releases, then the growth of each kind up to its share. A kind without more
   * titles gives no part of its share to the other kind.
   */
  private async growthStep(progress: TmdbDailyProgress, signal: AbortSignal): Promise<ImportStep> {
    const releases = await this.queue.newReleases(this.batchSize());

    if (releases.length)
      return proceed(CatalogImportPhase.Growth, {
        ...progress,
        batch: releases,
        releases: true,
      });

    const daily = share(this.limits.dailyTitles);
    const step = share(this.batchSize());
    const batch: string[] = [];

    for (const kind of KINDS) {
      const missing = daily[kind] - (progress.added?.[kind] ?? 0);

      if (missing <= 0) continue;

      const category = TMDB_KIND_CATEGORIES[kind];
      const { complete, exhausted } = await this.discovery.reach(kind);
      const ready = complete === null ? 0 : await this.queue.countGrowth(category, complete);

      if (!exhausted && ready < QUEUE_DAYS * daily[kind]) {
        await this.discovery.read(kind, signal);

        return proceed(CatalogImportPhase.Growth, progress);
      }

      batch.push(
        ...(await this.queue.nextGrowth(category, complete ?? 0, Math.min(step[kind], missing))),
      );
    }

    if (!batch.length)
      return { ...proceed(CatalogImportPhase.Growth, progress), result: ImportStepResult.Done };

    return proceed(CatalogImportPhase.Growth, { ...progress, batch, releases: false });
  }

  /** The number of titles that one detail step reads. */
  private batchSize(): number {
    return this.limits.perSecond * STEP_SECONDS;
  }
}
