import type { Locale } from '@filecab/contracts';

const DAY_MS = 86_400_000;

/** The units of a relative date, from the largest. Each unit starts at its number of days. */
const DATE_UNITS = [
  { unit: 'year', days: 365 },
  { unit: 'month', days: 30 },
  { unit: 'week', days: 7 },
] as const;

/** Returns the day number of a date in the local time zone. */
function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

/** Describes a past date in calendar days, weeks, months or years, for example "yesterday". */
export function relativeDate(value: string, locale: Locale, now = new Date()): string {
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  // A client clock that is behind the server must not show a future date.
  const days = Math.max(0, localDay(now) - localDay(new Date(value)));
  const unit = DATE_UNITS.find((item) => days >= item.days);

  return unit
    ? format.format(-Math.floor(days / unit.days), unit.unit)
    : format.format(-days, 'day');
}
