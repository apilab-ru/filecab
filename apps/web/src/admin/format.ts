/** Formats a time as a local date and time. */
export function formatDateTime(value: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

/** Splits a period in milliseconds into full hours and the remaining minutes. */
export function durationParts(milliseconds: number): { hours: number; minutes: number } {
  const total = Math.max(0, Math.floor(milliseconds / 60000));

  return { hours: Math.floor(total / 60), minutes: total % 60 };
}
