import type { CookieOptions, Response } from 'express';
import type { ApiEnvironment } from '../config/environment';
import { COOKIE_NAMES } from './credentials';

/** Selects the website cookie names for the API mode. */
export function sessionCookieNames(environment: ApiEnvironment) {
  return COOKIE_NAMES[environment.mode === 'production' ? 'production' : 'development'];
}

/** Returns the shared HttpOnly options of every website session cookie. */
export function sessionCookieOptions(environment: ApiEnvironment): CookieOptions {
  return {
    httpOnly: true,
    secure: environment.mode === 'production',
    sameSite: 'lax',
    path: '/',
  };
}

/** Removes the website access and refresh cookies. */
export function clearSessionCookies(response: Response, environment: ApiEnvironment): void {
  const names = sessionCookieNames(environment);

  response.clearCookie(names.access, sessionCookieOptions(environment));
  response.clearCookie(names.refresh, sessionCookieOptions(environment));
}
