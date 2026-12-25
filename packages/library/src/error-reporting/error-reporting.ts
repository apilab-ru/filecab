import { sanitizeSentryEvent } from './sentry-event';
import * as Sentry from '@sentry/browser';

/** Settings for client error reporting. */
export interface ErrorReportingOptions {
  /** The public Sentry DSN. An empty value disables reporting. */
  dsn: string | undefined;
  /** The build mode, for example `production`. */
  environment: string;
  /** The client that sends the events, for example `web` or `extension`. */
  application: string;
}

/** Starts Sentry error reporting for a client page or worker. */
export function initErrorReporting({ dsn, environment, application }: ErrorReportingOptions): void {
  Sentry.init({
    dsn: dsn?.trim() || undefined,
    environment,
    tracesSampleRate: 0,
    maxBreadcrumbs: 0,
    initialScope: { tags: { application } },
    beforeSend: sanitizeSentryEvent,
  });
}
