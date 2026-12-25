import { ApiErrorCode } from '@filecab/contracts';
import * as Sentry from '@sentry/nestjs';
import { ApiException } from '../http/api-error';

/** The safe parts of an error. */
export interface FailureReason {
  code: string;
  status: number;
  message: string;
}

/** Describes a failure of one provider record or catalog item for Sentry. */
export interface FailureReport {
  /** The `api_error_code` tag. */
  code: string;
  level?: 'warning' | 'error';
  /** The provider of the record. Without it, the report has no provider and item tags. */
  provider?: string;
  /** The provider ID of the record, or null when the failure concerns no single record. */
  itemId?: string | null;
  /** The message before the reason. */
  subject: string;
  /** Replaces the reason that comes from the error. */
  reason?: FailureReason;
  /** Other IDs, for example the job ID. */
  context?: Record<string, string>;
}

/** Tells whether the identity service found a conflict. */
export function isIdentityConflict(error: unknown): error is ApiException {
  return error instanceof ApiException && error.code === ApiErrorCode.Conflict;
}

/** Returns the safe reason of an error. An unknown error gives no details. */
function failureReason(error: unknown): FailureReason {
  return error instanceof ApiException
    ? { code: error.code, status: error.httpStatus, message: error.safeMessage }
    : { code: 'unexpected', status: 500, message: 'Unexpected error' };
}

/**
 * Reports a failure of a catalog job or search. The Sentry sanitizer replaces exception values
 * with the `api_error` message, so the item and the reason go into that message and context.
 */
export function reportFailure(
  error: unknown,
  {
    code,
    level = 'warning',
    provider,
    itemId = null,
    subject,
    reason = failureReason(error),
    context,
  }: FailureReport,
): void {
  Sentry.withScope((scope) => {
    scope.setLevel(level);
    scope.setTag('api_error_code', code);
    scope.setTag('reason', reason.code);

    if (provider) scope.setTag('provider', provider);

    if (itemId) scope.setTag('item_id', itemId);

    scope.setContext('api_error', {
      code,
      status: reason.status,
      message: `${subject}: ${reason.message}`,
      ...(provider ? { provider, itemId } : {}),
      ...context,
    });

    if (error instanceof ApiException && error.providerDiagnostic)
      scope.setContext('provider_failure', { ...error.providerDiagnostic });

    Sentry.captureException(error);
  });
}

/** Reports a problem of one provider record as a warning. */
export function reportRecordFailure(
  provider: string,
  id: string,
  code: string,
  error: ApiException,
): void {
  reportFailure(error, { code, provider, itemId: id, subject: `Catalog record ${provider}:${id}` });
}
