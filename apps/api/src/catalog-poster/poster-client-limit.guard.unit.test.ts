import 'reflect-metadata';
import { ApiErrorCode } from '@filecab/contracts';
import type { ExecutionContext } from '@nestjs/common';
import { expect, test } from 'vitest';
import { AUTH_CONTEXT, type AuthGuard, type AuthenticatedRequest } from '../auth/auth.guard';
import { ApiException } from '../http/api-error';
import { PosterClientLimitGuard } from './poster-client-limit.guard';

/** Accepts `Bearer <account>` and rejects `Bearer expired`. */
const AUTH = {
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const ownerId = request.headers.authorization!.slice('Bearer '.length);

    if (ownerId === 'expired') throw new ApiException(401, ApiErrorCode.Unauthorized, 'Expired');

    request[AUTH_CONTEXT] = { ownerId } as AuthenticatedRequest[typeof AUTH_CONTEXT];

    return true;
  },
} as unknown as AuthGuard;

/** Builds a request context of one client. */
function client(ip: string, authorization?: string): ExecutionContext {
  const request = { ip, headers: authorization ? { authorization } : {} };

  return { switchToHttp: () => ({ getRequest: () => request }) } as unknown as ExecutionContext;
}

test('limits one account across addresses, and ignores invalid credentials', async () => {
  const guard = new PosterClientLimitGuard(AUTH);

  for (let index = 0; index < 120; index += 1)
    expect(await guard.canActivate(client(`10.0.0.${index}`, 'Bearer owner'))).toBe(true);

  await expect(guard.canActivate(client('10.0.1.1', 'Bearer owner'))).rejects.toMatchObject({
    httpStatus: 429,
  });
  expect(await guard.canActivate(client('10.0.1.2', 'Bearer other'))).toBe(true);
  expect(await guard.canActivate(client('10.0.1.3', 'Bearer expired'))).toBe(true);
});
