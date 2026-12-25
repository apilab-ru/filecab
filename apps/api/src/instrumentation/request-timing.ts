import { AsyncLocalStorage } from 'node:async_hooks';
import * as Sentry from '@sentry/nestjs';
import type { Request, Response } from 'express';

const SLOW_REQUEST_MS = 3000;

const HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE']);

type RequestPart = 'postgres' | 'smotret' | 'tmdb' | 'kinopoisk' | 'shikimori' | 'google';

/** Records only operational fields and, for slow requests, a safe timing breakdown. */
export interface RequestDiagnostic {
  correlationId: string;
  method: string;
  status: number | null;
  elapsedMs: number;
  route?: string;
  outcome?: 'finished' | 'aborted';
  timingMs?: Record<RequestPart | 'other', number>;
}

/** Measures elapsed wall time with at least one operation in progress. */
class ActiveTime {
  private active = 0;
  private started = 0;
  private elapsed = 0;

  enter(now: number): void {
    if (this.active++ === 0) this.started = now;
  }

  leave(now: number): void {
    if (--this.active === 0) this.elapsed += now - this.started;
  }

  read(now: number): number {
    return this.elapsed + (this.active > 0 ? now - this.started : 0);
  }
}

/** Holds request-local timing without capturing any request values. */
class RequestTiming {
  readonly parts = new Map<RequestPart, ActiveTime>();
  readonly measured = new ActiveTime();
  ended = false;
}

const TIMING = new AsyncLocalStorage<RequestTiming>();

/** Measures a database or provider operation only when it belongs to an active request. */
export function measureRequestPart<T>(part: RequestPart, run: () => Promise<T>): Promise<T> {
  const timing = TIMING.getStore();

  if (!timing || timing.ended) return run();

  let active = timing.parts.get(part);

  if (!active) {
    active = new ActiveTime();
    timing.parts.set(part, active);
  }

  const started = performance.now();
  active.enter(started);
  timing.measured.enter(started);
  const finish = () => {
    const now = performance.now();
    active.leave(now);
    timing.measured.leave(now);
  };

  try {
    return run().finally(finish);
  } catch (error) {
    finish();
    throw error;
  }
}

/** Logs request completion and sends a warning for slow production requests. */
export function observeRequest(
  request: Request,
  response: Response,
  correlationId: string,
  production: boolean,
  diagnostic: (record: RequestDiagnostic) => void,
  next: () => void,
): void {
  const started = performance.now();
  const timing = production ? new RequestTiming() : undefined;
  const method = HTTP_METHODS.has(request.method) ? request.method : 'OTHER';
  const complete = (outcome: 'finished' | 'aborted') => {
    const now = performance.now();
    const elapsed = now - started;
    const record = {
      correlationId,
      method,
      status: outcome === 'finished' || response.headersSent ? response.statusCode : null,
      elapsedMs: Math.round(elapsed),
    };

    if (timing) timing.ended = true;

    if (timing && elapsed > SLOW_REQUEST_MS) {
      const route = typeof request.route?.path === 'string' ? request.route.path : 'unmatched';
      const timingMs = {
        postgres: Math.round(timing.parts.get('postgres')?.read(now) ?? 0),
        smotret: Math.round(timing.parts.get('smotret')?.read(now) ?? 0),
        tmdb: Math.round(timing.parts.get('tmdb')?.read(now) ?? 0),
        kinopoisk: Math.round(timing.parts.get('kinopoisk')?.read(now) ?? 0),
        shikimori: Math.round(timing.parts.get('shikimori')?.read(now) ?? 0),
        google: Math.round(timing.parts.get('google')?.read(now) ?? 0),
        other: Math.round(elapsed - timing.measured.read(now)),
      };
      diagnostic({ ...record, route, outcome, timingMs });
      Sentry.withScope((scope) => {
        scope.setFingerprint(['slow-api-request', method, route]);
        scope.setTag('correlation_id', correlationId);
        scope.setContext('api_request', { method, route });
        scope.setContext('api_timing', {
          elapsedMs: record.elapsedMs,
          status: record.status,
          outcome,
          ...timingMs,
        });
        Sentry.captureMessage('Slow API request', 'warning');
      });
    } else if (outcome === 'finished') {
      diagnostic(record);
    }
  };
  response.once('finish', () => complete('finished'));
  response.once('close', () => {
    if (!response.writableFinished) complete('aborted');
  });

  if (timing) TIMING.run(timing, next);
  else next();
}
