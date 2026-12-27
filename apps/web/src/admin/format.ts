const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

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

/** Formats a number of bytes with a binary unit. */
export function formatBytes(bytes: number, locale: string): string {
  const exponent =
    bytes > 0 ? Math.min(Math.floor(Math.log2(bytes) / 10), BYTE_UNITS.length - 1) : 0;
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
    bytes / 1024 ** exponent,
  );

  return `${value} ${BYTE_UNITS[exponent]}`;
}
