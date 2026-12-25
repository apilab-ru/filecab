import type { PrismaClient } from '../generated/prisma/client';
import { DOWNLOAD_PAUSE } from './poster-pause';

/** `ProviderRequestSlot` rows of the started downloads, for the limit of each second. */
const RATE_SLOTS = 'tmdb-image';

/** `ProviderRequestSlot` rows of the running downloads. The end of a download deletes its row. */
const ACTIVE_SLOTS = 'tmdb-image-active';

/** One `ProviderRequestSlot` row shows that a resolve request waits in some instance. */
const ROUTE_WAITS = 'tmdb-image-route-waits';

/** At most 4 downloads run at the same time, for all instances. */
const MAX_ACTIVE = 4;

/** A stopped instance keeps its active slots for at most 30 s. A download is always shorter. */
const ACTIVE_LIFE_MS = 30_000;

/** The pump asks again at least each second, so the route marker stays fresh. */
const MAX_POLL_MS = 1000;

/** The poll interval while other instances use all active slots. */
const ACTIVE_POLL_MS = 100;

/** The worker takes no slot while a route marker is younger than this. */
const ROUTE_MARKER_MS = 1500;

/** Who waits for a download slot. The route always goes first. */
export enum PosterPriority {
  Route = 'route',
  Worker = 'worker',
}

/** The results of a wait for a download slot. */
export enum PosterSlotStatus {
  Granted = 'granted',
  Busy = 'busy',
  Paused = 'paused',
}

/** The result of a wait for a download slot. A granted slot must be released. */
export type PosterSlot =
  | { status: PosterSlotStatus.Granted; id: string }
  | { status: PosterSlotStatus.Busy }
  | { status: PosterSlotStatus.Paused; leftMs: number };

/** One waiting download of this process. */
interface Waiter {
  resolve: (slot: PosterSlot) => void;
  reject: (error: unknown) => void;
  timer: NodeJS.Timeout;
}

/** One try to take a slot. `waitMs` is the time until the next try. */
type SlotAttempt = PosterSlot | { status: null; waitMs: number };

/** The shared limiter state, read under the advisory lock. All values use the database time. */
interface LimiterState {
  pauseLeft: number | null;
  active: number;
  rateAge: number | null;
  routeAge: number | null;
}

/**
 * Limits the poster downloads of all instances through `ProviderRequestSlot` rows. In a process,
 * one pump asks for all waiting downloads, so many waits use one database connection.
 */
export class PosterDownloadLimiter {
  private readonly waiters: Readonly<Record<PosterPriority, Waiter[]>> = {
    [PosterPriority.Route]: [],
    [PosterPriority.Worker]: [],
  };

  private pumping = false;
  private wake: (() => void) | null = null;

  constructor(
    private readonly database: PrismaClient,
    private readonly downloadsPerSecond: number,
  ) {}

  /** Waits for a download slot, at most `maxWaitMs`. */
  acquire(priority: PosterPriority, maxWaitMs: number): Promise<PosterSlot> {
    return new Promise((resolve, reject) => {
      const queue = this.waiters[priority];
      const waiter: Waiter = {
        resolve,
        reject,
        timer: setTimeout(
          () => {
            queue.splice(queue.indexOf(waiter), 1);
            resolve({ status: PosterSlotStatus.Busy });
          },
          Math.max(0, maxWaitMs),
        ),
      };
      queue.push(waiter);
      this.wake?.();
      void this.pump();
    });
  }

  /** Ends a running download. The rate limit still counts it. */
  async release(id: string): Promise<void> {
    await this.database.$executeRaw`
      DELETE FROM "ProviderRequestSlot" WHERE "id" = ${id}::bigint`;
    this.wake?.();
  }

  /** Ends all waits at the stop of the process. */
  close(): void {
    this.settleAll((waiter) => waiter.resolve({ status: PosterSlotStatus.Busy }));
    this.wake?.();
  }

  /** Takes slots until no download waits in this process. */
  private async pump(): Promise<void> {
    if (this.pumping) return;

    this.pumping = true;

    try {
      for (let next = this.nextPriority(); next; next = this.nextPriority()) {
        const attempt = await this.take(next);

        if (attempt.status === PosterSlotStatus.Granted) {
          const waiter = this.shiftWaiter();

          if (waiter) waiter.resolve(attempt);
          else await this.release(attempt.id);
        } else if (attempt.status === null) {
          // A resolve request that arrived during the try does not wait for the worker.
          if (this.nextPriority() === next) await this.rest(Math.min(attempt.waitMs, MAX_POLL_MS));
        } else {
          this.settleAll((waiter) => waiter.resolve(attempt));
        }
      }
    } catch (error) {
      this.settleAll((waiter) => waiter.reject(error));
    } finally {
      this.pumping = false;
    }
  }

  /** Returns the priority of the next waiting download. */
  private nextPriority(): PosterPriority | null {
    if (this.waiters[PosterPriority.Route].length) return PosterPriority.Route;

    return this.waiters[PosterPriority.Worker].length ? PosterPriority.Worker : null;
  }

  /** Removes the next waiting download from its queue. */
  private shiftWaiter(): Waiter | null {
    const waiter =
      this.waiters[PosterPriority.Route].shift() ?? this.waiters[PosterPriority.Worker].shift();

    if (!waiter) return null;

    clearTimeout(waiter.timer);

    return waiter;
  }

  /** Ends all waits of this process. */
  private settleAll(settle: (waiter: Waiter) => void): void {
    for (let waiter = this.shiftWaiter(); waiter; waiter = this.shiftWaiter()) settle(waiter);
  }

  /** Waits until the next try. A new wait or a finished download ends it early. */
  private rest(milliseconds: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.wake = null;
        resolve();
      };
      const timer = setTimeout(done, milliseconds);
      this.wake = done;
    });
  }

  /** Tries to take one slot. An advisory lock serializes the check of all instances. */
  private take(priority: PosterPriority): Promise<SlotAttempt> {
    return this.database.$transaction(async (transaction): Promise<SlotAttempt> => {
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(hashtext('catalog-poster-download'))::text`;
      await transaction.$executeRaw`
        DELETE FROM "ProviderRequestSlot"
        WHERE "provider" IN (${RATE_SLOTS}, ${ACTIVE_SLOTS}, ${ROUTE_WAITS})
          AND "takenAt" < clock_timestamp() - ${ACTIVE_LIFE_MS} * interval '1 millisecond'`;
      const [state] = await transaction.$queryRaw<LimiterState[]>`
        SELECT
          (SELECT EXTRACT(EPOCH FROM ("pausedUntil" - clock_timestamp())) * 1000
            FROM "ProviderPause" WHERE "provider" = ${DOWNLOAD_PAUSE})::float8 AS "pauseLeft",
          (SELECT count(*) FROM "ProviderRequestSlot"
            WHERE "provider" = ${ACTIVE_SLOTS})::int AS "active",
          (SELECT EXTRACT(EPOCH FROM (clock_timestamp() - "takenAt")) * 1000
            FROM "ProviderRequestSlot" WHERE "provider" = ${RATE_SLOTS}
            ORDER BY "takenAt" DESC
            OFFSET ${this.downloadsPerSecond - 1} LIMIT 1)::float8 AS "rateAge",
          (SELECT EXTRACT(EPOCH FROM (clock_timestamp() - max("takenAt"))) * 1000
            FROM "ProviderRequestSlot" WHERE "provider" = ${ROUTE_WAITS})::float8 AS "routeAge"`;

      if (!state) throw new Error('Poster limiter state is missing');

      if (state.pauseLeft !== null && state.pauseLeft > 0)
        return { status: PosterSlotStatus.Paused, leftMs: Math.ceil(state.pauseLeft) };

      const waitMs = this.waitMs(priority, state);

      if (waitMs > 0) {
        if (priority === PosterPriority.Route) {
          await transaction.$executeRaw`
            DELETE FROM "ProviderRequestSlot" WHERE "provider" = ${ROUTE_WAITS}`;
          await transaction.$executeRaw`
            INSERT INTO "ProviderRequestSlot" ("provider", "takenAt")
            VALUES (${ROUTE_WAITS}, clock_timestamp())`;
        }

        return { status: null, waitMs };
      }

      const rows = await transaction.$queryRaw<Array<{ id: string; provider: string }>>`
        INSERT INTO "ProviderRequestSlot" ("provider", "takenAt")
        VALUES (${RATE_SLOTS}, clock_timestamp()), (${ACTIVE_SLOTS}, clock_timestamp())
        RETURNING "id"::text AS "id", "provider"`;

      return {
        status: PosterSlotStatus.Granted,
        id: rows.find((row) => row.provider === ACTIVE_SLOTS)!.id,
      };
    });
  }

  /** Returns 0 when a slot is free now, or the time until the next try. */
  private waitMs(priority: PosterPriority, state: LimiterState): number {
    if (
      priority === PosterPriority.Worker &&
      state.routeAge !== null &&
      state.routeAge < ROUTE_MARKER_MS
    )
      return Math.ceil(ROUTE_MARKER_MS - state.routeAge);

    if (state.active >= MAX_ACTIVE) return ACTIVE_POLL_MS;

    if (state.rateAge !== null && state.rateAge < 1000) return Math.ceil(1000 - state.rateAge);

    return 0;
  }
}
