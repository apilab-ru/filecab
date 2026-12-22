import { ApiErrorCode } from '@filecab/contracts';
import type { Request } from 'express';
import { ApiException } from '../http/api-error';
import { PublicRateLimiter } from '../http/public-rate-limit';

/** Link requests that one account can send in each 60 s window. */
const LINK_ACCOUNT_LIMIT = 10;

/** Link requests that one IP address can send in each 60 s window. */
const LINK_ADDRESS_LIMIT = 30;

/** Counts link requests for one endpoint by account and by IP address. */
export interface LinkLimiters {
  account: PublicRateLimiter;
  address: PublicRateLimiter;
}

/** Creates the fixed-window limiters of one link endpoint. */
export function linkLimiters(): LinkLimiters {
  return {
    account: new PublicRateLimiter(LINK_ACCOUNT_LIMIT),
    address: new PublicRateLimiter(LINK_ADDRESS_LIMIT),
  };
}

/** Rejects a request that is not from one exact allowlisted origin, in every NODE_ENV. */
export function assertOrigin(request: Request, origins: string[], csrfHeader: boolean): void {
  const origin = request.get('origin');

  if (
    !origin ||
    !origins.includes(origin) ||
    (csrfHeader && request.get('x-filecab-request') !== '1')
  )
    throw new ApiException(403, ApiErrorCode.Forbidden, 'Origin is not allowed for this operation');
}

/** Records one link request and rejects it when the account or the address is over its limit. */
export function takeLinkLimit(limiters: LinkLimiters, ownerId: string, request: Request): void {
  const wait = Math.max(
    limiters.address.take(request.ip ?? 'unknown'),
    limiters.account.take(ownerId),
  );

  if (wait > 0)
    throw new ApiException(
      429,
      ApiErrorCode.RateLimited,
      'Too many requests',
      true,
      undefined,
      wait,
    );
}
