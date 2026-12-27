/** Returns the first UTC day of a period that ends today, as `YYYY-MM-DD`. */
export function periodStart(days: number): string {
  return new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
}
