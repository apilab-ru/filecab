import { describe, expect, it } from 'vitest';
import type {
  DecadeObservation,
  SessionCandidate,
  SessionOrderContext,
} from './model-session-ordering.js';
import { orderSessionCandidates } from './order-session-candidates.js';

/** Makes a candidate whose key is its base rank. */
function candidate(baseRank: number, fields: Partial<SessionCandidate> = {}): SessionCandidate {
  return {
    key: `title:${baseRank}`,
    catalogId: String(baseRank),
    baseRank,
    year: null,
    decade: null,
    franchise: null,
    isSequelOfWatched: false,
    ...fields,
  };
}

/** Orders the candidates with the given decade outcomes and returns their base ranks. */
function orderedRanks(
  candidates: SessionCandidate[],
  decadeObservations: DecadeObservation[] = [],
): number[] {
  const context: SessionOrderContext = {
    watchedCatalogIds: new Set(),
    decidedCatalogIds: new Set(),
    decadeObservations,
  };

  return orderSessionCandidates(candidates, context).map((item) => item.baseRank);
}

describe('orderSessionCandidates', () => {
  it('returns nothing for no candidates', () => {
    expect(orderedRanks([])).toEqual([]);
  });

  it('keeps the base order without sequels and evidence', () => {
    const candidates = [
      candidate(3, { decade: 1990 }),
      candidate(1, { decade: 1980 }),
      candidate(2),
    ];

    expect(orderedRanks(candidates)).toEqual([1, 2, 3]);
  });

  it('alternates the best base rank with sequels of watched titles', () => {
    const candidates = [1, 2, 3, 4, 5, 6].map((rank) =>
      candidate(rank, { isSequelOfWatched: rank >= 5 }),
    );

    expect(orderedRanks(candidates)).toEqual([1, 5, 2, 6, 3, 4]);
  });

  it('prefers a sequel to a decade with a high Seen share', () => {
    const candidates = [
      candidate(1),
      candidate(2, { decade: 1990 }),
      candidate(3, { decade: 1980, isSequelOfWatched: true }),
    ];
    const observations = [
      { decade: 1990, seen: 10, notSeen: 0 },
      { decade: 1980, seen: 0, notSeen: 10 },
    ];

    expect(orderedRanks(candidates, observations)).toEqual([1, 3, 2]);
  });

  it('pulls a small sample towards the overall share', () => {
    // Overall 0.5. 1990: 2 of 2 is 4.5 / 7 = 0.64. 2000: 16 of 20 is 18.5 / 25 = 0.74.
    const candidates = [
      candidate(1),
      candidate(2, { decade: 1990 }),
      candidate(3, { decade: 2000 }),
    ];
    const observations = [
      { decade: 1990, seen: 2, notSeen: 0 },
      { decade: 2000, seen: 16, notSeen: 4 },
      { decade: 1970, seen: 0, notSeen: 14 },
    ];

    expect(orderedRanks(candidates, observations)).toEqual([1, 3, 2]);
  });

  it('follows the share of a decade with many observations', () => {
    // Overall 0.5. 1990: 30 of 30 is 32.5 / 35 = 0.93. 2000: 16 of 20 is 0.74.
    const candidates = [
      candidate(1),
      candidate(2, { decade: 2000 }),
      candidate(3, { decade: 1990 }),
    ];
    const observations = [
      { decade: 1990, seen: 30, notSeen: 0 },
      { decade: 2000, seen: 16, notSeen: 4 },
      { decade: 1970, seen: 0, notSeen: 42 },
    ];

    expect(orderedRanks(candidates, observations)).toEqual([1, 3, 2]);
  });

  it('puts an unobserved decade at the overall share', () => {
    const candidates = [
      candidate(1),
      candidate(2, { decade: 1980 }),
      candidate(3, { decade: 2010 }),
      candidate(4),
      candidate(5, { decade: 1990 }),
    ];
    const observations = [
      { decade: 1990, seen: 8, notSeen: 0 },
      { decade: 1980, seen: 0, notSeen: 8 },
    ];

    expect(orderedRanks(candidates, observations)).toEqual([1, 5, 2, 3, 4]);
  });

  it('gives the same order for any input order, with ties broken by catalog ID, then key', () => {
    const first = candidate(1, { key: 'title:z', catalogId: 'a' });
    const second = candidate(1, { key: 'franchise:b', catalogId: 'b' });
    const third = candidate(1, { key: 'title:b', catalogId: 'b' });
    const context: SessionOrderContext = {
      watchedCatalogIds: new Set(),
      decidedCatalogIds: new Set(),
      decadeObservations: [],
    };

    const forward = orderSessionCandidates([first, second, third], context);
    const backward = orderSessionCandidates([third, second, first, third], context);

    expect(forward.map((item) => item.key)).toEqual(['title:z', 'franchise:b', 'title:b']);
    expect(backward).toEqual(forward);
  });
});
