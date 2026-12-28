import type { Prisma, PrismaClient } from '../generated/prisma/client';
import { ListSyncProviderError } from './list-sync-adapter';

/** Allows at most `max` requests in each window of `windowMs`. */
export interface RateWindow {
  windowMs: number;
  max: number;
}

/**
 * A lower-priority user of a provider limit, for example a background catalog job. It takes at
 * most `windows` of the provider limit under its own `key`, and it leaves the last free slot of
 * each provider window to the users without a share. So list synchronization takes the next free
 * slot first.
 */
export interface RateShare {
  key: string;
  windows: RateWindow[];
}

/** Waits until a provider request is permitted. */
export interface RequestGate {
  acquire(): Promise<void>;
}

/**
 * The shared Shikimori limit. Shikimori allows 5 requests a second and 90 a minute; the rest is
 * space for bursts and OAuth. See specs/integration-shikimori-spec.md#scheduling-limits-and-failures.
 */
export const SHIKIMORI_PROVIDER_RATE: readonly RateWindow[] = [
  { windowMs: 1000, max: 4 },
  { windowMs: 60_000, max: 80 },
];

/** The share of the quick marking Shikimori job in the Shikimori limit. */
export const SHIKIMORI_CATALOG_RATE_SHARE: RateShare = {
  key: 'shikimori:catalog-job',
  windows: [
    { windowMs: 1000, max: 2 },
    { windowMs: 60_000, max: 40 },
  ],
};

/** A request waits at most 2 minutes for a free slot. Then the job retries later. */
const MAX_WAIT_MS = 2 * 60 * 1000;

/** Waits for the given time. */
function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Limits provider requests through PostgreSQL rows. An advisory lock serializes the slot
 * check, so all accounts and API instances share one limit for each provider.
 */
export class ProviderRateLimiter implements RequestGate {
  private readonly longestMs: number;

  constructor(
    private readonly database: PrismaClient,
    private readonly provider: string,
    private readonly windows: readonly RateWindow[],
    private readonly share?: RateShare,
  ) {
    this.longestMs = Math.max(
      ...[...windows, ...(share?.windows ?? [])].map((window) => window.windowMs),
    );
  }

  async acquire(): Promise<void> {
    const started = Date.now();

    while (true) {
      const wait = await this.take();

      if (wait === 0) return;

      if (Date.now() - started + wait > MAX_WAIT_MS) throw new ListSyncProviderError(true, wait);

      await sleep(wait);
    }
  }

  /** Takes a slot and returns 0, or returns the time until a slot is free. */
  private take(): Promise<number> {
    // A share user keeps the last slot of each provider window free for the other users.
    const reserve = this.share ? 1 : 0;
    const limits = this.windows.map((window) => ({
      windowMs: window.windowMs,
      max: Math.max(1, window.max - reserve),
    }));

    return this.database.$transaction(async (transaction) => {
      // All users of one provider take the same lock, also the share users.
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(hashtext(${`provider-rate:${this.provider}`}))::text`;
      let wait = await slotWait(transaction, this.provider, limits, this.longestMs);

      if (this.share)
        wait = Math.max(
          wait,
          await slotWait(transaction, this.share.key, this.share.windows, this.longestMs),
        );

      if (wait === 0) {
        await transaction.$executeRaw`
          INSERT INTO "ProviderRequestSlot" ("provider") VALUES (${this.provider})`;

        if (this.share)
          await transaction.$executeRaw`
            INSERT INTO "ProviderRequestSlot" ("provider") VALUES (${this.share.key})`;
      }

      return wait;
    });
  }
}

/**
 * Removes the old slots of a key and returns the time until each window of the key has a free
 * slot, or 0.
 */
async function slotWait(
  transaction: Prisma.TransactionClient,
  key: string,
  windows: readonly RateWindow[],
  longestMs: number,
): Promise<number> {
  const largest = Math.max(...windows.map((window) => window.max));
  await transaction.$executeRaw`
    DELETE FROM "ProviderRequestSlot"
    WHERE "provider" = ${key}
      AND "takenAt" < now() - ${longestMs} * interval '1 millisecond'`;
  // Ages in milliseconds, newest first. Database time keeps instances consistent.
  const rows = await transaction.$queryRaw<Array<{ age: number }>>`
    SELECT (EXTRACT(EPOCH FROM (now() - "takenAt")) * 1000)::float8 AS "age"
    FROM "ProviderRequestSlot"
    WHERE "provider" = ${key}
    ORDER BY "takenAt" DESC
    LIMIT ${largest}`;
  let wait = 0;

  for (const window of windows) {
    const oldest = rows[window.max - 1];

    if (oldest && oldest.age < window.windowMs)
      wait = Math.max(wait, Math.ceil(window.windowMs - oldest.age));
  }

  return wait;
}
