import * as Sentry from '@sentry/nestjs';
import type { PrismaClient } from '../generated/prisma/client';

/** The `ProviderPause` row that stops all downloads from the TMDB image origin. */
export const DOWNLOAD_PAUSE = 'tmdb-image';

/** The `ProviderPause` row that limits the full-store warning to one each day, for all instances. */
export const FULL_WARNING_PAUSE = 'catalog-poster-full-warning';

/** Starts a pause. Returns false when the pause runs already, so only one instance reports it. */
export async function startPause(
  database: PrismaClient,
  name: string,
  milliseconds: number,
): Promise<boolean> {
  const started = await database.$executeRaw`
    INSERT INTO "ProviderPause" ("provider", "pausedUntil")
    VALUES (${name}, clock_timestamp() + ${milliseconds} * interval '1 millisecond')
    ON CONFLICT ("provider") DO UPDATE SET "pausedUntil" = EXCLUDED."pausedUntil"
    WHERE "ProviderPause"."pausedUntil" <= clock_timestamp()`;

  return started > 0;
}

/** Returns the milliseconds until a pause ends, or 0 without a pause. Uses the database time. */
export async function pauseLeftMs(database: PrismaClient, name: string): Promise<number> {
  const rows = await database.$queryRaw<Array<{ left: number }>>`
    SELECT (EXTRACT(EPOCH FROM ("pausedUntil" - clock_timestamp())) * 1000)::float8 AS "left"
    FROM "ProviderPause" WHERE "provider" = ${name}`;

  return Math.max(0, Math.ceil(rows[0]?.left ?? 0));
}

/** Sends a poster warning to Sentry. The sanitizer keeps only the `api_error` context. */
export function reportPosterWarning(
  code: string,
  message: string,
  details: Record<string, unknown> = {},
): void {
  Sentry.withScope((scope) => {
    scope.setLevel('warning');
    scope.setTag('api_error_code', code);
    scope.setContext('api_error', { code, message, ...details });
    Sentry.captureMessage(message, 'warning');
  });
}
