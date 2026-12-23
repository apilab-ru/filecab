import { initErrorReporting } from '@filecab/library/error-reporting';

/** Starts error reporting in an extension page or in the service worker. */
export function startErrorReporting(): void {
  initErrorReporting({
    dsn: import.meta.env.WXT_PUBLIC_SENTRY_DSN,
    environment: import.meta.env.MODE,
    application: 'extension',
  });
}
