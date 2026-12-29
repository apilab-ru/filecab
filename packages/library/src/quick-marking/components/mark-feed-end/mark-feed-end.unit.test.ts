import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { Locale } from '@filecab/contracts';
import { expect, test } from 'vitest';
import { createI18n } from '../../../i18n/create-i18n';
import { MarkFeedEnd } from './mark-feed-end';
import type { MarkFeedEndProps } from './model-mark-feed-end';

const PROPS: MarkFeedEndProps = {
  answered: 37,
  total: 40,
  skippableCount: 3,
  failedCount: 0,
  skippedCount: null,
  onReview: () => {},
  onSkipRemaining: () => {},
  onFinish: () => {},
};

/** Renders the end of the feed as static English markup. */
function render(props: Partial<MarkFeedEndProps>): string {
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18n(Locale.En) },
      createElement(MarkFeedEnd, { ...PROPS, ...props }),
    ),
  );
}

test('offers the review and the bulk skip while items are unanswered', () => {
  const html = render({});

  expect(html).toContain('37 of 40 answered · 3 left unanswered');
  expect(html).toContain('Review unanswered');
  expect(html).toContain('Skip remaining 3');
  expect(html).not.toContain('Finish');
});

test('skips only the skippable items and hides the skip when none is left', () => {
  expect(render({ skippableCount: 2 })).toContain('Skip remaining 2');
  expect(render({ skippableCount: 0 })).not.toContain('Skip remaining');
});

test('offers Finish once all items are resolved, with the skip count', () => {
  const html = render({ answered: 40, skippableCount: 0, skippedCount: 3 });

  expect(html).toContain('Finish');
  expect(html).toContain('3 skipped');
  expect(html).not.toContain('Review unanswered');
});

test('offers Finish when only failed items are left', () => {
  const html = render({ answered: 38, failedCount: 2, skippableCount: 0 });

  expect(html).toContain('Finish');
  expect(html).toContain('Review unanswered');
});
