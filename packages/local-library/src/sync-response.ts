import { ApiErrorCode, SyncErrorCode, type SyncOperation } from '@filecab/contracts';
import type { SyncReply } from './models/sync-reply';
export type { SyncReply } from './models/sync-reply';

const SYNC_HTTP_ERRORS: Partial<Record<number, ApiErrorCode | SyncErrorCode>> = {
  400: ApiErrorCode.ValidationError,
  401: SyncErrorCode.AccountChanged,
  403: ApiErrorCode.Forbidden,
  404: SyncErrorCode.ApiOutdated,
  409: ApiErrorCode.Conflict,
  413: ApiErrorCode.PayloadTooLarge,
  429: ApiErrorCode.RateLimited,
  503: ApiErrorCode.ServiceUnavailable,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Recognizes the reset-required code without asserting a complete API error envelope. */
function isSyncResetRequired(data: unknown): data is { code: ApiErrorCode.SyncResetRequired } {
  return (
    data !== null &&
    typeof data === 'object' &&
    'code' in data &&
    data.code === ApiErrorCode.SyncResetRequired
  );
}

/** Keeps bounded validation paths and messages while excluding rejected values. */
function safeValidationIssues(data: unknown): { path: (string | number)[]; message: string }[] {
  if (!data || typeof data !== 'object' || !('issues' in data) || !Array.isArray(data.issues))
    return [];

  return data.issues.slice(0, 20).flatMap((issue) => {
    if (!issue || typeof issue !== 'object' || !('path' in issue) || !Array.isArray(issue.path))
      return [];

    const path = (issue.path as unknown[])
      .slice(0, 12)
      .filter(
        (part: unknown): part is string | number =>
          (typeof part === 'string' && part.length <= 80) ||
          (typeof part === 'number' && Number.isSafeInteger(part) && part >= 0),
      );
    const message = 'message' in issue && typeof issue.message === 'string' ? issue.message : '';

    return [{ path, message: message.slice(0, 240) }];
  });
}

/** Finds the ID of the pushed entry that the first validation issue names. */
function rejectedEntryId(body: unknown, rowIndex: string | number | undefined): string | undefined {
  const rows =
    body && typeof body === 'object' && 'rows' in body && Array.isArray(body.rows) ? body.rows : [];
  let index: number | undefined;

  if (typeof rowIndex === 'number') index = rowIndex;

  if (typeof rowIndex === 'string' && /^\d+$/.test(rowIndex)) index = Number(rowIndex);

  const row: unknown = index === undefined ? undefined : rows[index];
  const proposed = row && typeof row === 'object' && 'proposed' in row ? row.proposed : undefined;

  return proposed &&
    typeof proposed === 'object' &&
    'entryId' in proposed &&
    typeof proposed.entryId === 'string' &&
    UUID.test(proposed.entryId)
    ? proposed.entryId
    : undefined;
}

/**
 * Reads the response of a replication request. A failure keeps only its code, the operation, the
 * HTTP status, a valid correlation ID and bounded validation issues, never the response body.
 */
export async function readSyncResponse<T>(
  response: Response,
  operation: SyncOperation,
  body?: unknown,
): Promise<SyncReply<T>> {
  const requestId = response.headers.get('X-Correlation-ID');
  const correlationId = requestId && UUID.test(requestId) ? requestId : undefined;
  const diagnostic = {
    operation,
    status: response.status,
    ...(correlationId ? { correlationId } : {}),
  };
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    if (response.ok)
      return {
        error: ApiErrorCode.InvalidResponse,
        diagnostic: { ...diagnostic, code: ApiErrorCode.InvalidResponse },
      };
  }

  if (response.ok) return { data: data as T };

  let code = SYNC_HTTP_ERRORS[response.status];

  if (!code)
    code = response.status >= 500 ? SyncErrorCode.ServerError : SyncErrorCode.RequestFailed;

  if (isSyncResetRequired(data)) code = data.code;

  const issues = code === ApiErrorCode.ValidationError ? safeValidationIssues(data) : [];
  const entryId = rejectedEntryId(body, issues[0]?.path[1]);

  return {
    error: code,
    diagnostic: {
      ...diagnostic,
      code,
      ...(issues.length ? { issues, ...(entryId ? { entryId } : {}) } : {}),
    },
  };
}
