import { ApiErrorCode, QuickMarkingJobKind, QuickMarkingOutcome } from '@filecab/contracts';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { KinopoiskDayBudget } from '../catalog/kinopoisk-day-budget';
import { PROVIDER_PACE_MS, sleep } from '../catalog/provider-pause';
import type { ApiEnvironment } from '../config/environment';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import type { QuickMarkingJobRunner } from '../mark-queue/quick-marking-job-runner';
import type { QuickMarkingJobStore } from '../mark-queue/quick-marking-job-store';
import type { QuickMarkingScheduler } from '../mark-queue/quick-marking-scheduler';
import { pauseLeftMs } from './poster-pause';
import { selectVoteTitles, storeKinopoiskVotes } from './quick-marking-kinopoisk-store';
import { KinopoiskLookupError, KinopoiskPosterClient } from './worker-kinopoisk-client';
import { LOOKUP_PAUSE } from './worker-runner';

/** The wait for a spent budget without a known reset time. */
const UNKNOWN_RESET_WAIT_MS = 60 * 60 * 1000;

/** The pass continues this long after the reset, so that the next token read gives a new day. */
const RESET_MARGIN_MS = 60 * 1000;

/** The parts of the environment that the vote pass uses. */
export type KinopoiskVoteEnvironment = Pick<ApiEnvironment, 'catalog' | 'providers'>;

/** Replaces the outside world in tests. */
export interface KinopoiskVoteSettings {
  fetch?: typeof fetch;
  /** The wait after each request. */
  paceMs?: number;
}

/** The saved position of a run. A new job has none. */
interface VoteProgress {
  unmatchedIds?: string[];
}

/** Converts a failed request to the error that pauses or fails the job. */
function jobError(error: KinopoiskLookupError, origin: string): ApiException {
  const { status } = error;

  if (status === 429)
    return new ApiException(429, ApiErrorCode.RateLimited, 'Kinopoisk rate limit', true);

  // Another refusal of the request or of the key does not end with a wait.
  if (status && status >= 400 && status < 500 && status !== 403)
    return new ApiException(502, ApiErrorCode.InvalidResponse, 'Kinopoisk refused a request');

  return new ApiException(
    503,
    ApiErrorCode.ProviderUnavailable,
    'Kinopoisk is unavailable',
    true,
    undefined,
    undefined,
    {
      provider: 'kinopoisk',
      origin,
      operation: 'discovery',
      stage: status ? 'http' : 'transport',
      elapsedMs: 0,
      upstreamStatus: status,
    },
  );
}

/**
 * The quick marking Kinopoisk vote pass. It reads the votes of titles that have a Kinopoisk
 * poster, with its reserved part of the poster share. The data gives the position, so a paused or
 * restarted job continues where it stopped.
 */
export class QuickMarkingKinopoiskVoteRunner
  implements QuickMarkingJobRunner, OnApplicationBootstrap, OnModuleDestroy
{
  readonly job = QuickMarkingJobKind.KinopoiskVotes;
  private readonly budget: KinopoiskDayBudget;
  private readonly client: KinopoiskPosterClient | null;
  private readonly paceMs: number;

  constructor(
    private readonly store: QuickMarkingJobStore,
    private readonly database: PrismaClient,
    private readonly environment: KinopoiskVoteEnvironment,
    /** Starts the daily run. */
    private readonly scheduler: QuickMarkingScheduler,
    settings: KinopoiskVoteSettings = {},
  ) {
    const { enabled, origin, apiKey, dailyRequests } = environment.providers.kinopoisk;
    this.budget = new KinopoiskDayBudget(database, dailyRequests);
    this.client =
      enabled && apiKey ? new KinopoiskPosterClient(origin, apiKey, settings.fetch) : null;
    this.paceMs = settings.paceMs ?? PROVIDER_PACE_MS.kinopoisk!;
  }

  onApplicationBootstrap(): void {
    this.scheduler.onApplicationBootstrap();
  }

  onModuleDestroy(): void {
    this.scheduler.onModuleDestroy();
  }

  nextRunAt(): Date | null {
    return this.scheduler.nextRunAt();
  }

  requestsToday(): Promise<number> {
    return this.budget.voteRequestsToday();
  }

  async canStart(): Promise<string | null> {
    if (!this.client) return 'Kinopoisk is not enabled';

    if (!this.budget.hasVotePart(this.share()))
      return 'The Kinopoisk poster share gives the vote pass no request';

    return null;
  }

  async run(jobId: string, signal: AbortSignal): Promise<void> {
    const refusal = await this.canStart();

    if (refusal) throw new ApiException(409, ApiErrorCode.Conflict, refusal);

    try {
      // A title without a result stays unread. The job keeps it, so that one run asks for it only
      // one time, also after a wait for the next day.
      const { progress } = await this.store.position(jobId);
      const unmatchedIds = new Set((progress as VoteProgress).unmatchedIds);

      while (!signal.aborted && (await this.step(jobId, unmatchedIds, signal)));
    } catch (error) {
      if (!(error instanceof KinopoiskLookupError)) throw error;

      if (signal.aborted) return;

      if (!error.dayLimit) throw jobError(error, this.environment.providers.kinopoisk.origin);

      await this.budget.markExhausted();
      await this.pauseUntilReset(jobId);
    }
  }

  /** Sends one request. Returns false when the job ends, stops or waits. */
  private async step(
    jobId: string,
    unmatchedIds: Set<string>,
    signal: AbortSignal,
  ): Promise<boolean> {
    // A stop from another process clears the claim only at the next renewal, so check the job row.
    if (!(await this.store.isRunning(jobId))) return false;

    const titles = await selectVoteTitles(this.database, unmatchedIds);

    if (!titles.length) return false;

    const failurePauseMs = await pauseLeftMs(this.database, LOOKUP_PAUSE);

    // The dispatcher pauses the job and applies the provider pause limit.
    if (failurePauseMs > 0)
      throw new ApiException(
        429,
        ApiErrorCode.RateLimited,
        'Kinopoisk lookups are paused',
        true,
        undefined,
        Math.ceil(failurePauseMs / 1000),
      );

    const share = this.share();
    let dayStart = await this.budget.dayStart();

    if (!dayStart) {
      if (!(await this.budget.saveToken(await this.client!.token(signal))))
        throw new KinopoiskLookupError('Invalid reset time');

      dayStart = await this.budget.dayStart();
    }

    if (!dayStart || !(await this.budget.hasVoteBudget(share))) return this.pauseUntilReset(jobId);

    // A stop during the token read reserves no budget and sends no lookup.
    if (!(await this.store.isRunning(jobId))) return false;

    if (!(await this.budget.reserveVoteRequest(share))) return this.pauseUntilReset(jobId);

    await this.store.addCounts(jobId, { [QuickMarkingOutcome.Requests]: 1 });
    const found = await this.client!.posters(
      titles[0]!.category,
      [...new Set(titles.map((title) => title.tmdbId))],
      signal,
      false,
    );
    const read = await storeKinopoiskVotes(this.database, titles, found);

    for (const { catalogId } of titles) if (!read.has(catalogId)) unmatchedIds.add(catalogId);

    await this.store.savePosition(jobId, {
      cursor: null,
      progress: { unmatchedIds: [...unmatchedIds] },
    });

    const updated = titles.filter((title) => found.votes.has(title.tmdbId)).length;
    await this.store.addCounts(jobId, {
      [QuickMarkingOutcome.Updated]: updated,
      [QuickMarkingOutcome.Missing]: titles.length - updated,
    });
    await sleep(this.paceMs);

    return true;
  }

  /** The poster share of the day budget in percent. */
  private share(): number {
    return this.environment.catalog.posters.kinopoiskSharePercent;
  }

  /** Waits for the next budget day, without a provider pause. It returns false to end the run. */
  private async pauseUntilReset(jobId: string): Promise<false> {
    const left = await this.budget.msUntilReset();
    await this.store.wait(jobId, left === null ? UNKNOWN_RESET_WAIT_MS : left + RESET_MARGIN_MS);

    return false;
  }
}
