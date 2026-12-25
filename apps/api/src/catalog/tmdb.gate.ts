import { ApiErrorCode } from '@filecab/contracts';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import type { RequestGate } from '../list-sync/provider-rate-limiter';
import { TMDB_PROVIDER } from './tmdb.models';

/** The cooldown after an HTTP 429 without a usable `Retry-After`. */
const DEFAULT_COOLDOWN_SECONDS = 10;

/** A longer `Retry-After` stops the requests for at most 1 hour. Then TMDB can refuse again. */
const MAX_COOLDOWN_SECONDS = 60 * 60;

/** Permits TMDB requests for all API instances and stops them after a refused request. */
export interface TmdbRequestGate extends RequestGate {
  /** Stops all requests for the `Retry-After` time of an HTTP 429. */
  coolDown(retryAfterSeconds: number | undefined): Promise<void>;
}

/**
 * Adds the shared cooldown to the rate limit. The `ProviderPause` row of TMDB keeps the end of the
 * cooldown. Only SQL compares the times, because the session time zone can change a Prisma date.
 */
export class TmdbCooldownGate implements TmdbRequestGate {
  constructor(
    private readonly database: PrismaClient,
    private readonly limiter: RequestGate,
  ) {}

  /** Takes a rate limit slot. Throws a rate limit error with the remaining time in a cooldown. */
  async acquire(): Promise<void> {
    await this.limiter.acquire();

    // The check comes last, because a cooldown can start during the wait for the slot.
    const [pause] = await this.database.$queryRaw<Array<{ seconds: number }>>`
      SELECT CEIL(EXTRACT(EPOCH FROM ("pausedUntil" - clock_timestamp())))::float8 AS "seconds"
      FROM "ProviderPause"
      WHERE "provider" = ${TMDB_PROVIDER} AND "pausedUntil" > clock_timestamp()`;

    if (pause)
      throw new ApiException(
        429,
        ApiErrorCode.RateLimited,
        'TMDB requests wait for the rate limit',
        true,
        undefined,
        pause.seconds,
      );
  }

  /** Starts or extends the cooldown. A shorter cooldown does not end a longer one. */
  async coolDown(retryAfterSeconds = DEFAULT_COOLDOWN_SECONDS): Promise<void> {
    const seconds = Math.min(MAX_COOLDOWN_SECONDS, retryAfterSeconds);

    await this.database.$executeRaw`
      INSERT INTO "ProviderPause" ("provider", "pausedUntil")
      VALUES (${TMDB_PROVIDER}, clock_timestamp() + ${seconds} * interval '1 second')
      ON CONFLICT ("provider") DO UPDATE
      SET "pausedUntil" = GREATEST("ProviderPause"."pausedUntil", EXCLUDED."pausedUntil")`;
  }
}
