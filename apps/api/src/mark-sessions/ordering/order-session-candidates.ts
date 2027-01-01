import { createDecadeShareScore } from './decade-share.js';
import type { SessionCandidate, SessionOrderContext } from './model-session-ordering.js';

/** Compares two strings by code unit, independent of the locale. */
function compareText(left: string, right: string): number {
  if (left === right) {
    return 0;
  }

  return left < right ? -1 : 1;
}

/** Orders candidates by base rank, then by catalog ID, then by key. */
function compareByBaseRank(left: SessionCandidate, right: SessionCandidate): number {
  return (
    left.baseRank - right.baseRank ||
    compareText(left.catalogId, right.catalogId) ||
    compareText(left.key, right.key)
  );
}

/**
 * Applies the adaptive order. The first position and every second position after it take the best
 * remaining base rank. The other positions prefer sequels of watched titles, then decades with a
 * high Seen share. Each key occurs once.
 */
export function orderSessionCandidates(
  candidates: SessionCandidate[],
  context: SessionOrderContext,
): SessionCandidate[] {
  const scoreDecade = createDecadeShareScore(context.decadeObservations);
  const byBaseRank = [...candidates].sort(compareByBaseRank);
  const byPreference = [...byBaseRank].sort(
    (left, right) =>
      Number(right.isSequelOfWatched) - Number(left.isSequelOfWatched) ||
      scoreDecade(right.decade) - scoreDecade(left.decade) ||
      compareByBaseRank(left, right),
  );
  const uniqueCount = new Set(candidates.map((candidate) => candidate.key)).size;
  const taken = new Set<string>();
  const ordered: SessionCandidate[] = [];
  let baseIndex = 0;
  let preferenceIndex = 0;

  while (ordered.length < uniqueCount) {
    let next: SessionCandidate;

    if (ordered.length % 2 === 0) {
      while (taken.has(byBaseRank[baseIndex]!.key)) baseIndex += 1;
      next = byBaseRank[baseIndex]!;
    } else {
      while (taken.has(byPreference[preferenceIndex]!.key)) preferenceIndex += 1;
      next = byPreference[preferenceIndex]!;
    }

    taken.add(next.key);
    ordered.push(next);
  }

  return ordered;
}
