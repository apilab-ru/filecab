import { Category, Locale } from '@filecab/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { expect, test } from 'vitest';
import { createI18n } from '../../../i18n/create-i18n';
import { MarkNextKind } from '../../models/mark-next';
import { MarkSummary } from './mark-summary';
import type { MarkSummaryProps } from './model-mark-summary';

const PROPS: MarkSummaryProps = {
  category: Category.Films,
  periodLabel: '1990s',
  answered: 7,
  total: 7,
  summary: {
    seen: 4,
    planned: 1,
    otherStatuses: 0,
    notSeen: 1,
    unsure: 1,
    unanswered: 0,
    rateAddedEntryIds: ['a', 'b'],
  },
  watching: 1,
  exhausted: true,
  next: { kind: MarkNextKind.Period, label: '1980s' },
  onRateAdded: () => {},
  onNext: () => {},
  onOpenLibrary: () => {},
  onDone: () => {},
};

/** Renders the summary as static English markup. */
function render(props: Partial<MarkSummaryProps>): string {
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18n(Locale.En) },
      createElement(MarkSummary, { ...PROPS, ...props }),
    ),
  );
}

test('offers Rate added and the next period of a last session', () => {
  const markup = render({});

  expect(markup).toContain('Rate added · 2');
  expect(markup).toContain('Next period: 1980s');
  expect(markup).toContain('including 1 Watching');
  expect(markup).toContain('last session');
});

test('hides Rate added without additions and offers the next session', () => {
  const markup = render({
    summary: { ...PROPS.summary, rateAddedEntryIds: [] },
    exhausted: false,
    next: { kind: MarkNextKind.Session, label: '' },
  });

  expect(markup).not.toContain('Rate added');
  expect(markup).not.toContain('last session');
  expect(markup).toContain('Next 40');
});
