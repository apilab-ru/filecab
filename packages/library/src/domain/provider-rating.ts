import type { Snapshot } from '@filecab/contracts';

/** Returns the average provider rating on a 10-point scale, or 0 when no provider rates the title. */
export function providerRating(snapshot: Snapshot): number {
  const scores = snapshot.providerRatings
    .filter(
      ({ value, scale }) =>
        Number.isFinite(value) &&
        Number.isFinite(scale) &&
        value > 0 &&
        scale > 0 &&
        value <= scale,
    )
    .map(({ value, scale }) => (value / scale) * 10);

  return scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : 0;
}
