import 'reflect-metadata';
import * as Sentry from '@sentry/nestjs';
import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { afterEach, expect, test, vi } from 'vitest';
import { ApiErrorCode } from '@filecab/contracts';
import { ApiException, sendApiError } from '../http/api-error';
import { sanitizeSentryEvent } from './sentry-event';
import { measureRequestPart, observeRequest, type RequestDiagnostic } from './request-timing';

afterEach(async () => {
  vi.restoreAllMocks();
  await Sentry.close(1000);
});

/** Collects events from the SDK without sending network requests. */
function collectEvents(): Sentry.ErrorEvent[] {
  const events: Sentry.ErrorEvent[] = [];
  Sentry.init({
    dsn: 'https://public@example.test/1',
    defaultIntegrations: false,
    beforeSend: sanitizeSentryEvent,
    transport: () => ({
      send: async (envelope) => {
        for (const [header, payload] of envelope[1]) {
          if (header.type === 'event') events.push(payload as Sentry.ErrorEvent);
        }

        return { statusCode: 200 };
      },
      flush: async () => true,
    }),
  });

  return events;
}

/** Lets the test finish an operation after it advances the clock. */
function deferredOperation(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });

  return { promise, resolve };
}

test('handled provider schema failures produce a sanitized event through the real SDK transport', async () => {
  const events = collectEvents();
  const response = {
    headersSent: true,
    getHeader: () => 'correlation-fixture',
    req: {
      method: 'GET',
      route: { path: '/api/v1/catalog/search' },
      originalUrl: '/api/v1/catalog/search?query=private-search',
      headers: { authorization: 'private-key' },
    },
  };
  sendApiError(
    new ApiException(
      502,
      ApiErrorCode.InvalidResponse,
      'Kinopoisk returned an invalid catalog response',
      true,
      undefined,
      undefined,
      {
        provider: 'kinopoisk',
        origin: 'https://api.poiskkino.dev',
        operation: 'search',
        stage: 'schema',
        elapsedMs: 1,
        validationFields: ['docs.0.year'],
      },
    ),
    response as never,
  );
  await Sentry.flush(1000);
  expect(events).toHaveLength(1);
  expect(events[0].contexts?.provider_failure?.validationFields).toEqual(['docs.0.year']);
  expect(events[0].request).toEqual({ method: 'GET', url: '/api/v1/catalog/search' });
  expect(events[0].tags?.correlation_id).toBe('correlation-fixture');
  expect(JSON.stringify(events)).not.toContain('private-');
});

test('a failed raw query reports its database codes without the database message', async () => {
  const events = collectEvents();
  const error = Object.assign(new Error('Raw query failed: private-message'), {
    name: 'PrismaClientKnownRequestError',
    code: 'P2010',
    meta: {
      driverAdapterError: Object.assign(new Error('private-driver-message'), {
        name: 'DriverAdapterError',
        cause: {
          kind: 'TableDoesNotExist',
          table: 'private-table',
          originalCode: '42P01',
          originalMessage: 'relation "private-table" does not exist',
        },
      }),
    },
  });
  Sentry.captureException(error);
  await Sentry.flush(1000);

  expect(events).toHaveLength(1);
  expect(events[0].message).toBe('Unhandled API error: P2010 42P01');
  expect(events[0].contexts?.database_error).toEqual({
    prismaCode: 'P2010',
    driverCode: '42P01',
    kind: 'TableDoesNotExist',
  });
  expect(JSON.stringify(events)).not.toContain('private-');
});

test('a database connection failure reports its network code or its kind', async () => {
  const events = collectEvents();
  const unconverted = Object.assign(new Error('private-host'), {
    name: 'PrismaClientKnownRequestError',
    code: 'ECONNREFUSED',
  });
  const converted = Object.assign(new Error('private-host'), {
    name: 'DriverAdapterError',
    cause: { kind: 'DatabaseNotReachable', host: 'private-host' },
  });
  const fileError = Object.assign(new Error('private-path'), { code: 'ENOENT' });
  Sentry.captureException(unconverted);
  Sentry.captureException(converted);
  Sentry.captureException(fileError);
  await Sentry.flush(1000);

  expect(events.map((event) => event.message)).toEqual([
    'Unhandled API error: ECONNREFUSED',
    'Unhandled API error: DatabaseNotReachable',
    'Unhandled API error',
  ]);
  expect(JSON.stringify(events)).not.toContain('private-');
});

test('slow production requests report safe timing across overlapping work and disconnects', async () => {
  const events = collectEvents();
  const logs: RequestDiagnostic[] = [];
  const route = '/api/v1/catalog/:id';
  const request = {
    method: 'GET',
    route: { path: route },
    originalUrl: '/api/v1/catalog/private-id?query=private-search',
    headers: { authorization: 'private-key' },
  } as unknown as Request;
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  const fast = Object.assign(new EventEmitter(), { statusCode: 200, writableFinished: true });
  observeRequest(
    request,
    fast as unknown as Response,
    'fast',
    true,
    (log) => logs.push(log),
    () => {},
  );
  clock.mockReturnValue(3000);
  fast.emit('finish');

  const slow = Object.assign(new EventEmitter(), { statusCode: 200, writableFinished: true });
  const upstream = deferredOperation();
  let provider!: Promise<void>;
  let postgres!: Promise<void>;
  observeRequest(
    request,
    slow as unknown as Response,
    'slow',
    true,
    (log) => logs.push(log),
    () => {
      clock.mockReturnValue(3200);
      provider = measureRequestPart('smotret', () => upstream.promise);
      clock.mockReturnValue(3300);
      postgres = measureRequestPart('postgres', async () => {
        clock.mockReturnValue(3800);
      });
    },
  );
  await postgres;
  clock.mockReturnValue(6000);
  upstream.resolve();
  await provider;
  clock.mockReturnValue(6400);
  slow.emit('finish');
  slow.emit('close');

  const aborted = new EventEmitter();
  const pending = deferredOperation();
  let unfinished!: Promise<void>;
  observeRequest(
    request,
    aborted as unknown as Response,
    'aborted',
    true,
    (log) => logs.push(log),
    () => {
      unfinished = measureRequestPart('kinopoisk', () => pending.promise);
    },
  );
  clock.mockReturnValue(9900);
  aborted.emit('close');
  pending.resolve();
  await unfinished;
  await Sentry.flush(1000);

  expect(logs).toMatchObject([
    { correlationId: 'fast', status: 200, elapsedMs: 3000 },
    {
      correlationId: 'slow',
      route,
      status: 200,
      elapsedMs: 3400,
      outcome: 'finished',
      timingMs: { postgres: 500, smotret: 2800, other: 600 },
    },
    {
      correlationId: 'aborted',
      status: null,
      elapsedMs: 3500,
      outcome: 'aborted',
      timingMs: { kinopoisk: 3500, other: 0 },
    },
  ]);
  expect(events).toHaveLength(2);
  expect(events[0]).toMatchObject({
    message: 'Slow API request',
    level: 'warning',
    fingerprint: ['slow-api-request', 'GET', route],
    tags: { correlation_id: 'slow' },
    contexts: { api_timing: { elapsedMs: 3400, postgres: 500, smotret: 2800, other: 600 } },
    request: { method: 'GET', url: route },
  });
  expect(JSON.stringify({ events, logs })).not.toContain('private-');
});
