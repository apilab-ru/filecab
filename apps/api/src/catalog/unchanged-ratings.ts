import type { ProviderRating, Snapshot } from '@filecab/contracts';

/**
 * Keeps the stored form of a rating whose value did not change. Its read time stays, so a read
 * without changes gives an equal snapshot and publishes no library entries.
 */
export function unchangedRatings(stored: Snapshot, incoming: Snapshot): ProviderRating[] {
  return incoming.providerRatings.map(
    (rating) =>
      stored.providerRatings.find(
        (known) =>
          known.provenance.source === rating.provenance.source &&
          known.value === rating.value &&
          known.scale === rating.scale,
      ) ?? rating,
  );
}
