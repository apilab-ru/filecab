/**
 * Tells the release state of a TV series or an anime title. TMDB gives it for TV series and
 * Shikimori for anime. See specs/quick-marking.md#catalog-fields.
 */
export enum ReleaseState {
  /** No episode or release yet. */
  Announced = 'announced',
  /** At least one episode released, and the series is still in production or airing. */
  Airing = 'airing',
  Complete = 'complete',
}
