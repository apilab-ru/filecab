import type { ApiEnvironment } from '../config/environment';
import type { PrismaClient } from '../generated/prisma/client';
import type { ListSyncAdapter } from './list-sync-adapter';
import { ProviderRateLimiter, SHIKIMORI_PROVIDER_RATE } from './provider-rate-limiter';
import { ShikimoriListAdapter } from './shikimori-list.adapter';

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
      new ProviderRateLimiter(database, 'shikimori', SHIKIMORI_PROVIDER_RATE),
    ),
  ];
}
