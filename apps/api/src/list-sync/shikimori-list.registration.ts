import type { ApiEnvironment } from '../config/environment';
import type { PrismaClient } from '../generated/prisma/client';
import type { ListSyncAdapter } from './list-sync-adapter';
import { ProviderRateLimiter, type RateWindow } from './provider-rate-limiter';
import { ShikimoriListAdapter } from './shikimori-list.adapter';

/** Shikimori allows 5 requests a second and 90 a minute. Keep space for bursts and OAuth. */
const SHIKIMORI_RATE: RateWindow[] = [
  { windowMs: 1000, max: 4 },
  { windowMs: 60_000, max: 80 },
];

/** Lists the Shikimori list adapter, or nothing when Shikimori is disabled or incomplete. */
export function shikimoriListAdapters(
  environment: ApiEnvironment,
  database: PrismaClient,
): ListSyncAdapter[] {
  const shikimori = environment.providers.shikimori;

  if (
    !shikimori.enabled ||
    !shikimori.clientId ||
    !shikimori.clientSecret ||
    !shikimori.callbackUrl ||
    !shikimori.userAgent
  )
    return [];

  return [
    new ShikimoriListAdapter(
      {
        origin: shikimori.origin,
        clientId: shikimori.clientId,
        clientSecret: shikimori.clientSecret,
        callbackUrl: shikimori.callbackUrl,
        userAgent: shikimori.userAgent,
      },
      new ProviderRateLimiter(database, 'shikimori', SHIKIMORI_RATE),
    ),
  ];
}
