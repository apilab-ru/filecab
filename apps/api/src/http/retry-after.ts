/** Reads the delay of a `Retry-After` header, seconds or an HTTP date, as seconds. */
export function retryAfterSeconds(response: Response): number | undefined {
  const value = response.headers.get('retry-after');

  if (!value) return undefined;

  if (/^\d+$/.test(value)) return Number(value);

  const date = Date.parse(value);

  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : undefined;
}
