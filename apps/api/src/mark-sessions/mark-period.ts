import { MarkPeriodPreset, type MarkPeriod } from '@filecab/contracts';
import type { MarkPeriodYears, MarkSessionFilter } from './model-mark-sessions';

/** The first year of the decades of quick marking. Earlier years are the Earlier period. */
export const MARK_PERIOD_FIRST_DECADE = 1970;

/** Matches the periods: a preset, a decade from 1970 to 2020, or one year of such a decade. */
export const MARK_PERIOD_PATTERN = /^(?:all|earlier|(?:19[7-9]|20[0-2])0s|(?:19[7-9]|20[0-2])\d)$/;

/**
 * Returns the release years of a period, or null for all years. A decade is `1990s`, a year of a
 * decade is `1994`.
 */
export function markPeriodYears(period: MarkPeriod): MarkPeriodYears | null {
  if (period === MarkPeriodPreset.All) return null;

  if (period === MarkPeriodPreset.Earlier) return { from: null, to: MARK_PERIOD_FIRST_DECADE - 1 };

  if (period.endsWith('s')) {
    const decade = Number(period.slice(0, -1));

    return { from: decade, to: decade + 9 };
  }

  const year = Number(period);

  return { from: year, to: year };
}

/** Returns the key of the queue position of one filter combination. */
export function markSessionFilterKey(filter: MarkSessionFilter): string {
  return [filter.category, filter.period, filter.genre ?? '', filter.country ?? ''].join('|');
}
