import { sanitizeSentryEvent } from './sentry-event';
import type { ErrorEvent } from '@sentry/browser';
import { describe, expect, it } from 'vitest';

describe('sanitizeSentryEvent', () => {
  it('keeps the page path and removes private event content', () => {
    const event: ErrorEvent = {
      type: undefined,
      request: {
        url: 'https://filecab.apilab.ru/library?search=secret#note',
        headers: { Cookie: 'session=1' },
      },
      user: { id: 'owner' },
      extra: { note: 'private' },
      breadcrumbs: [{ message: 'typed secret' }],
    };

    const result = sanitizeSentryEvent(event);

    expect(result.request).toEqual({ url: 'https://filecab.apilab.ru/library' });
    expect(result.user).toBeUndefined();
    expect(result.extra).toBeUndefined();
    expect(result.breadcrumbs).toEqual([]);
  });
});
