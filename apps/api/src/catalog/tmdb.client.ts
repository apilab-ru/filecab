import { ApiErrorCode } from '@filecab/contracts';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import * as Sentry from '@sentry/nestjs';
import { ApiException } from '../http/api-error';
import { readLimitedBody } from '../http/read-limited-body';
import { retryAfterSeconds } from '../http/retry-after';
import { measureRequestPart } from '../instrumentation/request-timing';
import { ListSyncProviderError } from '../list-sync/list-sync-adapter';
import type { ProviderDiagnostic } from '../models/provider-diagnostic';
import { sleep } from './provider-pause';
import {
  TmdbChangesPageDto,
  TmdbDetailDto,
  TmdbFindDto,
  TmdbGenreListDto,
  TmdbRowsPageDto,
} from './tmdb.dto';
import type { TmdbRequestGate } from './tmdb.gate';
import { TMDB_PROVIDER, type TmdbKind } from './tmdb.models';
import { validationFields } from './validation-fields';

/**
 * The largest accepted response. It is fixed, because one detail contains all translations and
 * all seasons of a record and can exceed the default budget of the search providers.
 */
const MAX_RESPONSE_BYTES = 2_000_000;

/** The parts that one detail request adds to the record. */
const DETAIL_PARTS = 'translations,external_ids,keywords,alternative_titles';

/** The longest wait before a retry. */
const MAX_RETRY_WAIT_MS = 2000;

/** Connection settings of the TMDB API. */
export interface TmdbClientOptions {
  origin: string;
  accessToken: string;
  timeoutMs: number;
  /** Extra attempts after a connection failure or a server error. */
  retries: number;
}

/** Limits of one request that the caller sets. */
export interface TmdbRequestLimits {
  /** Cancels the request. */
  signal?: AbortSignal;
  /** Can only lower the fixed response limit. */
  maxResponseBytes?: number;
}

/** Identifies a TMDB request for the failure diagnostics. */
interface TmdbRequest extends TmdbRequestLimits {
  path: string;
  parameters: Record<string, string>;
  operation: ProviderDiagnostic['operation'];
}

/** Tells whether a second attempt can succeed: a connection failure or a server error. */
function isTransient(error: unknown): boolean {
  if (!(error instanceof ApiException)) return false;

  const { stage, upstreamStatus = 0 } = error.providerDiagnostic ?? {};

  return (
    stage === 'transport' ||
    error.code === ApiErrorCode.TransportError ||
    (stage === 'http' && upstreamStatus >= 500)
  );
}

/** Tells whether TMDB answered that a record does not exist (HTTP 404). */
export function isTmdbRecordMissing(error: unknown): boolean {
  return (
    error instanceof ApiException &&
    error.code === ApiErrorCode.NotFound &&
    error.providerDiagnostic?.provider === TMDB_PROVIDER &&
    error.providerDiagnostic.upstreamStatus === 404
  );
}

/**
 * Sends the TMDB requests: authentication, the shared rate limit, retries, the size limit and the
 * response validation. Errors never contain the token.
 */
export class TmdbClient {
  constructor(
    private readonly options: TmdbClientOptions,
    private readonly gate: TmdbRequestGate,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  /** Reads one discover page with the given filters. */
  discover(kind: TmdbKind, parameters: Record<string, string>): Promise<TmdbRowsPageDto> {
    return this.read(
      { path: `/3/discover/${kind}`, parameters, operation: 'discovery' },
      TmdbRowsPageDto,
    );
  }

  /** Reads one text search page. */
  search(kind: TmdbKind, parameters: Record<string, string>): Promise<TmdbRowsPageDto> {
    return this.read(
      { path: `/3/search/${kind}`, parameters, operation: 'search' },
      TmdbRowsPageDto,
    );
  }

  /** Reads the genre dictionary of one kind in one language. */
  genres(kind: TmdbKind, language: string, limits: TmdbRequestLimits): Promise<TmdbGenreListDto> {
    return this.read(
      {
        ...limits,
        path: `/3/genre/${kind}/list`,
        parameters: { language },
        operation: 'discovery',
      },
      TmdbGenreListDto,
    );
  }

  /** Reads one page of changed record IDs. */
  changes(kind: TmdbKind, parameters: Record<string, string>): Promise<TmdbChangesPageDto> {
    return this.read(
      { path: `/3/${kind}/changes`, parameters, operation: 'discovery' },
      TmdbChangesPageDto,
    );
  }

  /** Finds the records of an IMDb ID. The caller checks the ID format. */
  findByImdbId(imdbId: string): Promise<TmdbFindDto> {
    return this.read(
      {
        path: `/3/find/${imdbId}`,
        parameters: { external_source: 'imdb_id' },
        operation: 'details',
      },
      TmdbFindDto,
    );
  }

  /** Reads one record with its translations, external IDs, keywords and other names. */
  async detail(kind: TmdbKind, id: number): Promise<TmdbDetailDto> {
    const request: TmdbRequest = {
      path: `/3/${kind}/${id}`,
      parameters: { language: 'en-US', append_to_response: DETAIL_PARTS },
      operation: 'details',
    };
    const detail = await this.read(request, TmdbDetailDto);

    if (detail.id !== id) throw this.schemaFailure(request, ['id']);

    return detail;
  }

  /** Sends a request with retries and validates the response. */
  private async read<Result extends object>(
    request: TmdbRequest,
    type: new () => Result,
  ): Promise<Result> {
    const value = await measureRequestPart('tmdb', () => this.requestWithRetries(request));

    if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw this.schemaFailure(request, ['response']);

    const result = plainToInstance(type, value);
    const errors = validateSync(result, {
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });

    if (errors.length) throw this.schemaFailure(request, validationFields(errors));

    if (
      request.parameters.page &&
      'page' in result &&
      String(result.page) !== request.parameters.page
    )
      throw this.schemaFailure(request, ['page']);

    return result;
  }

  /** Repeats a request after a transient failure. HTTP 429 fails at once, so that a job pauses. */
  private async requestWithRetries(request: TmdbRequest): Promise<unknown> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.takeSlot();

        return await this.request(request);
      } catch (error) {
        const final = attempt >= this.options.retries || request.signal?.aborted;

        if (final || !isTransient(error)) throw error;

        await sleep(Math.min(MAX_RETRY_WAIT_MS, 100 * 2 ** attempt));
      }
    }
  }

  /** Waits for a slot of the shared rate limit. */
  private async takeSlot(): Promise<void> {
    try {
      await this.gate.acquire();
    } catch (error) {
      if (!(error instanceof ListSyncProviderError)) throw error;

      throw new ApiException(
        429,
        ApiErrorCode.RateLimited,
        'TMDB request capacity is full',
        true,
        undefined,
        Math.ceil((error.retryAfterMs ?? 1000) / 1000),
      );
    }
  }

  /** Sends one request and maps each failure kind to its own error. */
  private async request({
    path,
    parameters,
    operation,
    signal,
    maxResponseBytes = MAX_RESPONSE_BYTES,
  }: TmdbRequest): Promise<unknown> {
    const started = performance.now();
    const url = new URL(path, this.options.origin);
    url.search = new URLSearchParams(parameters).toString();

    const failure = (
      status: number,
      code: ApiErrorCode,
      message: string,
      stage: ProviderDiagnostic['stage'],
      upstreamStatus?: number,
      retryAfter?: number,
    ) =>
      new ApiException(
        status,
        code,
        message,
        status >= 500 || status === 429,
        undefined,
        retryAfter,
        {
          provider: TMDB_PROVIDER,
          origin: url.origin,
          operation,
          stage,
          elapsedMs: Math.round(performance.now() - started),
          upstreamStatus,
        },
      );
    let response: Response;
    let body: Buffer | null;
    const timeout = AbortSignal.timeout(this.options.timeoutMs);

    try {
      response = await this.fetcher(url, {
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${this.options.accessToken}`,
        },
        // A redirect is a failure: the token goes only to the configured origin.
        redirect: 'manual',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      // The original error is dropped: it can describe the request with its headers.
      if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name))
        throw failure(504, ApiErrorCode.TransportError, 'TMDB request timed out', 'transport');

      throw failure(
        503,
        ApiErrorCode.ProviderUnavailable,
        'TMDB API connection failed',
        'transport',
      );
    }

    try {
      body = await readLimitedBody(response, Math.min(maxResponseBytes, MAX_RESPONSE_BYTES));
    } catch {
      throw failure(
        503,
        ApiErrorCode.TransportError,
        'TMDB response body could not be read',
        'body',
        response.status,
      );
    }

    const { status } = response;

    if (status === 429) {
      const retryAfter = retryAfterSeconds(response);

      try {
        await this.gate.coolDown(retryAfter);
      } catch (error) {
        // The caller still gets the rate limit error.
        Sentry.captureException(error);
      }

      throw failure(
        429,
        ApiErrorCode.RateLimited,
        'TMDB API rate limit was reached',
        'http',
        status,
        retryAfter,
      );
    }

    if (status === 401)
      throw failure(
        503,
        ApiErrorCode.ProviderUnavailable,
        'TMDB credentials were rejected',
        'http',
        status,
      );

    if (status === 403)
      throw failure(
        503,
        ApiErrorCode.ProviderUnavailable,
        'TMDB access was denied',
        'http',
        status,
      );

    if (status >= 500)
      throw failure(
        503,
        ApiErrorCode.ProviderUnavailable,
        'TMDB API is unavailable',
        'http',
        status,
      );

    if (body === null)
      throw failure(
        502,
        ApiErrorCode.InvalidResponse,
        'TMDB response exceeded its size limit',
        'body',
        status,
      );

    let value: unknown;

    try {
      value = JSON.parse(body.toString('utf8'));
    } catch {
      throw failure(
        502,
        ApiErrorCode.InvalidResponse,
        'TMDB response was not valid JSON',
        'json',
        status,
      );
    }

    // Only a TMDB error body proves a missing record. A proxy or a wrong origin also sends 404.
    if (status === 404 && typeof value === 'object' && value !== null && 'status_code' in value)
      throw failure(
        404,
        ApiErrorCode.NotFound,
        'Provider catalog record was not found',
        'http',
        status,
      );

    if (!response.ok)
      throw failure(
        502,
        ApiErrorCode.InvalidResponse,
        'TMDB API returned an unsuccessful response',
        'http',
        status,
      );

    return value;
  }

  /** Builds the error of a response that does not match the documented schema. */
  private schemaFailure({ operation }: TmdbRequest, fields: string[]): ApiException {
    return new ApiException(
      502,
      ApiErrorCode.InvalidResponse,
      'TMDB returned an invalid catalog response',
      true,
      undefined,
      undefined,
      {
        provider: TMDB_PROVIDER,
        origin: new URL(this.options.origin).origin,
        operation,
        stage: 'schema',
        elapsedMs: 0,
        validationFields: fields,
      },
    );
  }
}
