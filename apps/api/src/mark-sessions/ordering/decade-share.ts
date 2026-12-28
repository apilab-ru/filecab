import type { DecadeObservation } from './model-session-ordering.js';

/** The number of observations at the overall share that smooth the share of one decade. */
export const DECADE_SHARE_SMOOTHING_OBSERVATIONS = 5;

/**
 * Makes a score function for release decades: a higher score means a higher smoothed Seen share.
 * The score is the smoothed share multiplied by the total number of observations. This keeps the
 * numerator an integer, so that equal shares give equal numbers. Without evidence, all decades
 * have the same score.
 */
export function createDecadeShareScore(
  observations: DecadeObservation[],
): (decade: number | null) => number {
  const byDecade = new Map<number, { seen: number; total: number }>();
  let allSeen = 0;
  let allTotal = 0;

  for (const { decade, seen, notSeen } of observations) {
    const current = byDecade.get(decade) ?? { seen: 0, total: 0 };
    byDecade.set(decade, { seen: current.seen + seen, total: current.total + seen + notSeen });
    allSeen += seen;
    allTotal += seen + notSeen;
  }

  return (decade) => {
    const { seen, total } = (decade === null ? undefined : byDecade.get(decade)) ?? {
      seen: 0,
      total: 0,
    };

    return (
      (seen * allTotal + DECADE_SHARE_SMOOTHING_OBSERVATIONS * allSeen) /
      (total + DECADE_SHARE_SMOOTHING_OBSERVATIONS)
    );
  };
}
