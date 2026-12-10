import { expect, it } from 'vitest';
import { Locale } from '@filecab/contracts';
import { relativeDate } from './relative-date';

const NOW = new Date(2026, 11, 10, 0, 30);

it.each([
  [new Date(2026, 11, 10, 0, 10), 'today'],
  // Calendar days count, not periods of 24 hours.
  [new Date(2026, 11, 9, 23, 50), 'yesterday'],
  [new Date(2026, 11, 7), '3 days ago'],
  [new Date(2026, 11, 3), 'last week'],
  [new Date(2026, 10, 25), '2 weeks ago'],
  [new Date(2026, 10, 5), 'last month'],
  [new Date(2024, 11, 1), '2 years ago'],
  [new Date(2026, 11, 11), 'today'],
])('describes %s as %s', (date, text) => {
  expect(relativeDate(date.toISOString(), Locale.En, NOW)).toBe(text);
});

it('uses the interface language', () => {
  expect(relativeDate(new Date(2026, 11, 9).toISOString(), Locale.Ru, NOW)).toBe('вчера');
});
