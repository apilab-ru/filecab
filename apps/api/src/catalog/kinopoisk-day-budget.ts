import { Prisma, type PrismaClient } from '../generated/prisma/client';

/** The length of one budget day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** A later reset time than this is not a reset of the current day. */
const MAX_RESET_MS = 2 * DAY_MS;

/** The message of the 403 day-limit response, in the documented and the recorded form. */
const DAY_LIMIT_MESSAGE = /дневной лимит|daily request limit/i;

/** The part of the poster share that only the quick marking vote pass can use. */
const VOTE_PART_PERCENT = 10;

/**
 * The time of day of the reset as an interval: from the last token read, else 21:00 UTC. All
 * values are UTC.
 */
export const KINOPOISK_BUDGET_RESET_TIME_OF_DAY = Prisma.sql`COALESCE(
  (
    SELECT ("resetAt" AT TIME ZONE 'UTC')::time FROM "KinopoiskDayBudget"
    WHERE "tokenReadAt" IS NOT NULL ORDER BY "tokenReadAt" DESC LIMIT 1
  ),
  time '21:00'
)::interval`;

/** The next reset without a token read. */
const NEXT_RESET = Prisma.sql`(
  SELECT (date_trunc('day', (now() AT TIME ZONE 'UTC') - "time") + "time" + interval '1 day')
    AT TIME ZONE 'UTC'
  FROM (SELECT ${KINOPOISK_BUDGET_RESET_TIME_OF_DAY} AS "time") AS "reset"
)`;

/** Selects the current budget reset timestamp. A token read has priority over a provisional row. */
export const KINOPOISK_CURRENT_BUDGET_RESET_AT = Prisma.sql`(
  SELECT "resetAt" FROM "KinopoiskDayBudget" WHERE "resetAt" > now()
  ORDER BY ("tokenReadAt" IS NULL), "resetAt" LIMIT 1
)`;

/** The values of `GET /v1.5/token`. */
export interface KinopoiskTokenStatus {
  requestsLimit: number;
  requestsRemaining: number;
  resetAt: string;
}

/** Tells whether the body of a 403 response reports a used up day limit. */
export function isDayLimitBody(body: string): boolean {
  return DAY_LIMIT_MESSAGE.test(body);
}

/**
 * Counts the Kinopoisk requests of one day in `KinopoiskDayBudget`, for all instances. An
 * advisory lock makes each change atomic. All times are database times.
 */
export class KinopoiskDayBudget {
  constructor(
    private readonly database: PrismaClient,
    private readonly dailyRequests: number,
  ) {}

  /** Counts one search or detail request. Without a row of the day, it makes a provisional row. */
  async countRequest(): Promise<void> {
    await this.locked(async (transaction) => {
      await this.ensureRow(transaction);
      await transaction.$executeRaw`
        UPDATE "KinopoiskDayBudget" SET "requestsUsed" = "requestsUsed" + 1
        WHERE "resetAt" = ${KINOPOISK_CURRENT_BUDGET_RESET_AT}`;
    });
  }

  /** Marks the budget as used up until the reset. */
  async markExhausted(): Promise<void> {
    await this.locked(async (transaction) => {
      await this.ensureRow(transaction);
      await transaction.$executeRaw`
        UPDATE "KinopoiskDayBudget" SET "exhausted" = true WHERE "resetAt" = ${KINOPOISK_CURRENT_BUDGET_RESET_AT}`;
    });
  }

  /** Returns the start of the budget day as database text, or null without a token read. */
  async dayStart(): Promise<string | null> {
    const rows = await this.database.$queryRaw<Array<{ dayStart: string }>>`
      SELECT ("resetAt" - interval '24 hours')::text AS "dayStart" FROM "KinopoiskDayBudget"
      WHERE "resetAt" > now() AND "tokenReadAt" IS NOT NULL
      ORDER BY "resetAt" LIMIT 1`;

    return rows[0]?.dayStart ?? null;
  }

  /**
   * Stores a token read. It takes over the requests of a provisional row. Returns false for a
   * reset time that is not in the next 2 days.
   */
  async saveToken(status: KinopoiskTokenStatus): Promise<boolean> {
    const { requestsLimit, requestsRemaining, resetAt } = status;

    return this.locked(async (transaction) => {
      const [check] = await transaction.$queryRaw<[{ valid: boolean }]>`
        SELECT ${resetAt}::timestamptz > now()
          AND ${resetAt}::timestamptz <= now() + ${MAX_RESET_MS} * interval '1 millisecond'
          AS "valid"`;

      if (!check.valid) return false;

      const provisional = await transaction.$queryRaw<Array<{ used: number }>>`
        DELETE FROM "KinopoiskDayBudget"
        WHERE "resetAt" > now() AND "tokenReadAt" IS NULL
        RETURNING "requestsUsed" AS "used"`;
      const counted = provisional.reduce((sum, row) => sum + row.used, 0);
      const spent = Math.max(0, requestsLimit - requestsRemaining);
      await transaction.$executeRaw`
        INSERT INTO "KinopoiskDayBudget" AS "budget"
          ("resetAt", "requestsLimit", "requestsUsed", "exhausted", "tokenReadAt")
        VALUES (
          ${resetAt}::timestamptz, ${requestsLimit}, GREATEST(${counted}::int, ${spent}::int),
          ${requestsRemaining <= 0}, now()
        )
        ON CONFLICT ("resetAt") DO UPDATE SET
          "requestsLimit" = EXCLUDED."requestsLimit",
          "requestsUsed" = GREATEST("budget"."requestsUsed" + ${counted}::int, ${spent}::int),
          "exhausted" = "budget"."exhausted" OR EXCLUDED."exhausted",
          "tokenReadAt" = now()`;

      return true;
    });
  }

  /** Tells whether the configured day limit and share give the vote pass a request. */
  hasVotePart(sharePercent: number): boolean {
    return Math.floor((this.dailyRequests * sharePercent) / 100) > 0;
  }

  /** Tells without a change whether a poster worker request can be counted now. */
  async hasPosterBudget(sharePercent: number): Promise<boolean> {
    return this.has(this.posterBudget(sharePercent));
  }

  /** Tells without a change whether a vote pass request can be counted now. */
  async hasVoteBudget(sharePercent: number): Promise<boolean> {
    return this.has(this.voteBudget(sharePercent));
  }

  /**
   * Counts one poster worker request when the day limit and its part of the poster share permit
   * it. It needs a token read of the current day.
   */
  async reservePosterRequest(sharePercent: number): Promise<boolean> {
    return this.reserve(this.posterBudget(sharePercent), 0);
  }

  /**
   * Counts one request of the quick marking vote pass, within its reserved part of the poster
   * share. It counts as a poster request too.
   */
  async reserveVoteRequest(sharePercent: number): Promise<boolean> {
    return this.reserve(this.voteBudget(sharePercent), 1);
  }

  /** Returns the vote pass requests of the current day. */
  async voteRequestsToday(): Promise<number> {
    const rows = await this.database.$queryRaw<Array<{ used: number }>>`
      SELECT "voteRequests" AS "used" FROM "KinopoiskDayBudget"
      WHERE "resetAt" = ${KINOPOISK_CURRENT_BUDGET_RESET_AT}`;

    return rows[0]?.used ?? 0;
  }

  /** Returns the milliseconds until the reset of the current day, or null without a row. */
  async msUntilReset(): Promise<number | null> {
    const rows = await this.database.$queryRaw<Array<{ left: number }>>`
      SELECT (EXTRACT(EPOCH FROM ("resetAt" - now())) * 1000)::float8 AS "left"
      FROM "KinopoiskDayBudget" WHERE "resetAt" = ${KINOPOISK_CURRENT_BUDGET_RESET_AT}`;

    return rows[0] ? Math.ceil(rows[0].left) : null;
  }

  /** Tells whether the current row meets a budget condition. */
  private async has(condition: Prisma.Sql): Promise<boolean> {
    const rows = await this.database.$queryRaw<unknown[]>`
      SELECT 1 FROM "KinopoiskDayBudget" WHERE ${condition}`;

    return rows.length > 0;
  }

  /** Counts one request of the poster share, when the condition permits it. */
  private reserve(condition: Prisma.Sql, voteRequests: 0 | 1): Promise<boolean> {
    return this.locked(async (transaction) => {
      const updated = await transaction.$executeRaw`
        UPDATE "KinopoiskDayBudget"
        SET "requestsUsed" = "requestsUsed" + 1, "posterRequests" = "posterRequests" + 1,
          "voteRequests" = "voteRequests" + ${voteRequests}::int
        WHERE ${condition}`;

      return updated > 0;
    });
  }

  /** The poster worker has the poster share without the reserved part of the vote pass. */
  private posterBudget(sharePercent: number): Prisma.Sql {
    return Prisma.sql`${this.openBudget()}
      AND "posterRequests" - "voteRequests"
        < ${this.shareRequests(sharePercent)} - ${this.voteRequestsLimit(sharePercent)}`;
  }

  /** The vote pass has its reserved part, inside the poster share. */
  private voteBudget(sharePercent: number): Prisma.Sql {
    return Prisma.sql`${this.openBudget()}
      AND "voteRequests" < ${this.voteRequestsLimit(sharePercent)}
      AND "posterRequests" < ${this.shareRequests(sharePercent)}`;
  }

  /** The poster share of the current row in requests. */
  private shareRequests(sharePercent: number): Prisma.Sql {
    return Prisma.sql`(LEAST("requestsLimit", ${this.dailyRequests}::int)::bigint
      * ${sharePercent}::int / 100)`;
  }

  /** The reserved requests of the vote pass in the current row: at least 1 of a poster share. */
  private voteRequestsLimit(sharePercent: number): Prisma.Sql {
    return Prisma.sql`LEAST(${this.shareRequests(sharePercent)},
      GREATEST(1, ${this.shareRequests(sharePercent)} * ${VOTE_PART_PERCENT}::int / 100))`;
  }

  /** The condition of a current row that still has requests of the day. */
  private openBudget(): Prisma.Sql {
    return Prisma.sql`"resetAt" = ${KINOPOISK_CURRENT_BUDGET_RESET_AT}
      AND "tokenReadAt" IS NOT NULL
      AND NOT "exhausted"
      AND "requestsUsed" < "requestsLimit"`;
  }

  /** Makes a provisional row when no row of the current day exists. */
  private async ensureRow(transaction: Prisma.TransactionClient): Promise<void> {
    await transaction.$executeRaw`
      INSERT INTO "KinopoiskDayBudget" ("resetAt", "requestsLimit")
      SELECT ${NEXT_RESET}, ${this.dailyRequests}::int
      WHERE NOT EXISTS (SELECT 1 FROM "KinopoiskDayBudget" WHERE "resetAt" > now())
      ON CONFLICT ("resetAt") DO NOTHING`;
  }

  /** Runs a transaction that holds the budget lock of all instances. */
  private locked<T>(work: (transaction: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.database.$transaction(
      async (transaction) => {
        await transaction.$queryRaw`
          SELECT pg_advisory_xact_lock(hashtext('kinopoisk-day-budget'))::text`;

        return work(transaction);
      },
      { maxWait: 10_000 },
    );
  }
}
