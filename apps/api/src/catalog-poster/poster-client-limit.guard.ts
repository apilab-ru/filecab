import { ApiErrorCode } from '@filecab/contracts';
import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { AUTH_CONTEXT, AuthGuard, type AuthenticatedRequest } from '../auth/auth.guard';
import { ApiException } from '../http/api-error';
import { PublicRateLimiter } from '../http/public-rate-limit';

/** Resolve requests that one address or one account can send in each minute. */
const RESOLVE_LIMIT = 120;

/** The length of one limit window. */
const RESOLVE_WINDOW_MS = 60_000;

/**
 * Limits resolve requests for each IP address and each account. The route does not need a
 * sign-in: a request without valid credentials has only the limit of its address.
 */
@Injectable()
export class PosterClientLimitGuard implements CanActivate {
  private readonly addresses = new PublicRateLimiter(RESOLVE_LIMIT, RESOLVE_WINDOW_MS);
  private readonly accounts = new PublicRateLimiter(RESOLVE_LIMIT, RESOLVE_WINDOW_MS);

  constructor(@Inject(AuthGuard) private readonly auth: AuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    this.check(this.addresses.take(request.ip ?? 'unknown'));
    const accountId = await this.accountId(context, request);

    if (accountId) this.check(this.accounts.take(accountId));

    return true;
  }

  /** Reads the account of valid credentials. */
  private async accountId(
    context: ExecutionContext,
    request: AuthenticatedRequest,
  ): Promise<string | null> {
    if (!request.headers.authorization && !request.headers.cookie) return null;

    try {
      await this.auth.canActivate(context);
    } catch (error) {
      if (!(error instanceof ApiException)) throw error;
    }

    return request[AUTH_CONTEXT]?.ownerId ?? null;
  }

  /** Rejects a request that must wait. */
  private check(waitSeconds: number): void {
    if (waitSeconds > 0)
      throw new ApiException(
        429,
        ApiErrorCode.RateLimited,
        'Too many requests',
        true,
        undefined,
        waitSeconds,
      );
  }
}
