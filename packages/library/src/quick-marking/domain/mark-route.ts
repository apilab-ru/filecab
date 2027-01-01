import {
  Category,
  MarkDecisionKind,
  MarkPeriodPreset,
  type MarkPeriod,
  type MarkSessionRequest,
} from '@filecab/contracts';
import type { MarkFilters } from '../models/mark-filters';
import { MarkView } from '../models/mark-page-model';

/** The decade chips of the period filter, newest first. */
export const MARK_DECADES = [2020, 2010, 2000, 1990, 1980, 1970];

/** The first year of the oldest decade chip. Earlier holds the years before it. */
const MARK_OLDEST_DECADE_YEAR = Math.min(...MARK_DECADES);

/** Returns the decade of a period that is a decade or one year, or null for a preset. */
export function periodDecade(period: MarkPeriod): number | null {
  if (period === MarkPeriodPreset.All || period === MarkPeriodPreset.Earlier) return null;

  return Math.floor(Number.parseInt(period, 10) / 10) * 10;
}

/** Tells whether a release year is in the period. An unknown year is only in All years. */
export function periodContainsYear(period: MarkPeriod, year: number | null): boolean {
  if (period === MarkPeriodPreset.All) return true;

  if (year === null) return false;

  const decade = periodDecade(period);

  if (decade === null) return year < MARK_OLDEST_DECADE_YEAR;

  return period.endsWith('s') ? year - (year % 10) === decade : year === Number(period);
}

/** Reads a period. A value that no chip can select is All years. */
function readPeriod(value: string | null): MarkPeriod {
  if (value === MarkPeriodPreset.Earlier) return MarkPeriodPreset.Earlier;

  const match = /^(\d{4})(s?)$/.exec(value ?? '');

  if (!match) return MarkPeriodPreset.All;

  const year = Number(match[1]);

  if (!MARK_DECADES.includes(Math.floor(year / 10) * 10)) return MarkPeriodPreset.All;

  if (match[2] && year % 10 !== 0) return MarkPeriodPreset.All;

  return value as MarkPeriod;
}

/** Reads the filters of the marking page from the URL. Anime has no country. */
export function readMarkRequest(
  category: Category,
  parameters: URLSearchParams,
): MarkSessionRequest {
  return {
    category,
    period: readPeriod(parameters.get('period')),
    genre: parameters.get('genre') || null,
    country: category === Category.Anime ? null : parameters.get('country') || null,
  };
}

/** Reads the view of the URL. Grid is the default. */
export function readMarkView(parameters: URLSearchParams): MarkView {
  return parameters.get('view') === MarkView.Cards ? MarkView.Cards : MarkView.Grid;
}

/** Reads a private list from the URL, or null for the marking queue. */
export function readMarkList(parameters: URLSearchParams): MarkDecisionKind | null {
  const value = parameters.get('list');

  if (value === MarkDecisionKind.Skipped || value === MarkDecisionKind.Unsure) return value;

  return null;
}

/** Writes the filters to a copy of the URL parameters. Default values have no key. */
export function writeMarkFilters(
  parameters: URLSearchParams,
  filters: Omit<MarkFilters, 'list'> & Partial<Pick<MarkFilters, 'list'>>,
): URLSearchParams {
  const next = new URLSearchParams(parameters);
  const values = {
    period: filters.period === MarkPeriodPreset.All ? null : filters.period,
    genre: filters.genre,
    country: filters.country,
  };

  for (const [key, value] of Object.entries(values)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }

  if (filters.list) next.set('list', filters.list);
  else if (filters.list === null) next.delete('list');

  return next;
}
