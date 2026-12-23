import type { ErrorEvent } from '@sentry/browser';

/** Removes the query, the hash and other private content from a client Sentry event. */
export function sanitizeSentryEvent(event: ErrorEvent): ErrorEvent {
  const url = event.request?.url;

  event.request = url ? { url: stripUrlDetails(url) } : undefined;
  event.user = undefined;
  event.extra = undefined;
  event.breadcrumbs = [];

  return event;
}

/** Keeps only the origin and the path of a URL. */
function stripUrlDetails(url: string): string {
  try {
    const parsed = new URL(url);

    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return url.split(/[?#]/, 1)[0] ?? url;
  }
}
