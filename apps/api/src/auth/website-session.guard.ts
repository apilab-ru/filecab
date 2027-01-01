import { ApiErrorCode } from '@filecab/contracts';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ApiException } from '../http/api-error';
import { AUTH_CONTEXT, type AuthenticatedRequest } from './auth.guard';
import { AuthClient } from './credentials';

/**
 * Allows only a website session. Use it after AuthGuard. An extension bearer token gets the same
 * 401 as a missing credential, like the extension link route.
 */
@Injectable()
export class WebsiteSessionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const identity = context.switchToHttp().getRequest<AuthenticatedRequest>()[AUTH_CONTEXT];

    if (identity?.client !== AuthClient.Website)
      throw new ApiException(401, ApiErrorCode.Unauthorized, 'Authentication required');

    return true;
  }
}
