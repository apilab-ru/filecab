import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import { Locale, MarkDecisionKind, Status } from '@filecab/contracts';
import { expect, test } from 'vitest';
import { createI18n } from '../../../i18n/create-i18n';
import type { MarkGridItem } from '../../models/mark-grid-item';
import { MarkPosterTile } from './mark-poster-tile';
import { MarkTileTap, markTileTap } from './model-mark-poster-tile';

/** Returns an unanswered standalone item with the changes. */
function item(
  changes: Partial<MarkGridItem> = {},
  outcome: Partial<MarkGridItem['outcome']> = {},
): MarkGridItem {
  return {
    key: 'title:a',
    catalogId: 'a',
    snapshot: undefined,
    title: 'Lost',
    year: 2004,
    group: false,
    series: null,
    markedHere: false,
    pending: false,
    ...changes,
    outcome: {
      resolved: false,
      decision: null,
      statuses: {},
      external: false,
      failed: false,
      ...outcome,
    },
  };
}

/** Renders the tile as static English markup. */
function render(tile: MarkGridItem): string {
  const none = () => {};

  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n: createI18n(Locale.En) },
      createElement(MarkPosterTile, {
        item: tile,
        onMark: none,
        onClear: none,
        onOpen: none,
        onRetry: none,
        onWantToWatch: none,
        onStatus: none,
        onNotSeen: none,
        onDontRemember: none,
      }),
    ),
  );
}

test('a tap marks a title, restores only a mark made here and retries a failed save', () => {
  const seen = { statuses: { a: Status.Complete } };

  expect(markTileTap(item())).toBe(MarkTileTap.Mark);
  expect(markTileTap(item({}, { decision: MarkDecisionKind.Unsure }))).toBe(MarkTileTap.Mark);
  expect(markTileTap(item({ markedHere: true }, seen))).toBe(MarkTileTap.Clear);
  expect(markTileTap(item({}, seen))).toBe(MarkTileTap.Open);
  expect(markTileTap(item({ group: true }))).toBe(MarkTileTap.Open);
  expect(markTileTap(item({}, { failed: true }))).toBe(MarkTileTap.Retry);
  expect(markTileTap(item({ pending: true }))).toBe(MarkTileTap.None);
});

test('a poster click restores Not seen from this session and protects an existing decision', () => {
  const skipped = { decision: MarkDecisionKind.Skipped };

  expect(markTileTap(item({ markedHere: true }, skipped))).toBe(MarkTileTap.Clear);
  expect(markTileTap(item({ group: true, markedHere: true }, skipped))).toBe(MarkTileTap.Clear);
  expect(markTileTap(item({}, skipped))).toBe(MarkTileTap.Open);
});

test('shows the decision of a title as text and offers Retry after a failed save', () => {
  expect(render(item({}, { statuses: { a: Status.Process } }))).toContain('Watching');
  expect(render(item({}, { decision: MarkDecisionKind.Skipped }))).toContain('Not seen');
  expect(render(item({}, { decision: MarkDecisionKind.Unsure }))).toContain('Don’t remember');
  expect(render(item({}, { failed: true }))).toContain('Tap to retry');
  expect(render(item())).not.toContain('Tap to retry');
});

test('shows the series count of a franchise with entries', () => {
  const group = item(
    { group: true, series: { selected: 2, total: 4 } },
    { statuses: { b: Status.Complete } },
  );

  expect(render(group)).toContain('2 of 4 series');
});

test('names the title and year on each control', () => {
  const markup = render(item());

  expect(markup).toContain('aria-label="Lost (2004)"');
  expect(markup).toContain('Details of Lost (2004)');
  expect(markup).toContain('More decisions for Lost (2004)');
});
