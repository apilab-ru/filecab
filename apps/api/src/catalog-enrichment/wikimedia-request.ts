import { readLimitedBody } from '../http/read-limited-body';
import { ApiErrorCode } from '@filecab/contracts';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ApiException } from '../http/api-error';
import { retryAfterSeconds } from '../http/retry-after';
import type { ProviderDiagnostic } from '../models/provider-diagnostic';
import type { WikimediaOptions } from './models/wikimedia-options';

/** Identifies the application to Wikimedia. It contains no personal data. */
export const WIKIMEDIA_USER_AGENT = 'Filecab catalog integration';

/** Names a Wikimedia service in errors and diagnostics. */
export enum WikimediaService {
  Wikidata = 'wikidata',
  Wikipedia = 'wikipedia',
}

/** Creates the error of a response that Filecab cannot use. */
export function invalidResponse(service: WikimediaService): ApiException {
  return new ApiException(
    502,
    ApiErrorCode.InvalidResponse,
    `${service} returned an invalid response`,
  );
}

/** Validates a provider response against its DTO. */
export function validateResponse<T extends object>(
  service: WikimediaService,
  value: unknown,
  dto: new () => T,
): T {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw invalidResponse(service);

  const instance = plainToInstance(dto, value);

  if (validateSync(instance, { forbidUnknownValues: true }).length) throw invalidResponse(service);

  return instance;
}

/** Converts a failed HTTP status to an error that the job can pause or skip on. */
function statusError(service: WikimediaService, url: URL, response: Response): ApiException {
  if (response.status === 429)
    return new ApiException(
      429,
      ApiErrorCode.RateLimited,
      `${service} rate limit was reached`,
      true,
      undefined,
      retryAfterSeconds(response),
    );

  if (response.status === 403 || response.status >= 500) {
    const diagnostic: ProviderDiagnostic = {
      provider: service,
      origin: url.origin,
      operation: 'details',
      stage: 'http',
      elapsedMs: 0,
      upstreamStatus: response.status,
    };

    return new ApiException(
      503,
      ApiErrorCode.ProviderUnavailable,
      `${service} is unavailable`,
      true,
      undefined,
      undefined,
      diagnostic,
    );
  }

  return invalidResponse(service);
}

/** Reads a JSON body up to the size limit. */
async function readJson(
  service: WikimediaService,
  response: Response,
  maxResponseBytes: number,
): Promise<unknown> {
  const body = await readLimitedBody(response, maxResponseBytes);

  if (!body) throw invalidResponse(service);

  try {
    return JSON.parse(body.toString('utf8')) as unknown;
  } catch {
    throw invalidResponse(service);
  }
}

/**
 * Sends one GET request to a Wikimedia service. Returns null for a missing page. The job
 * handles retries, so a failure returns at once.
 */
export async function requestWikimedia(
  service: WikimediaService,
  url: URL,
  accept: string,
  options: WikimediaOptions,
  fetcher: typeof fetch,
): Promise<unknown> {
  try {
    const response = await fetcher(url, {
      headers: { accept, 'user-agent': WIKIMEDIA_USER_AGENT },
      signal: AbortSignal.timeout(options.timeoutMs),
      redirect: 'follow',
    });

    if (response.status === 404) return null;

    if (!response.ok) throw statusError(service, url, response);

    return await readJson(service, response, options.maxResponseBytes);
  } catch (error) {
    if (error instanceof ApiException) throw error;

    throw new ApiException(504, ApiErrorCode.TransportError, `${service} request failed`, true);
  }
}
