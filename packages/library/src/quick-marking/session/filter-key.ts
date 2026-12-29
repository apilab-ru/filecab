import { Category, type MarkSessionRequest } from '@filecab/contracts';

/** Returns the request with the filters that apply. Anime has no country filter. */
export function normalizeMarkSessionRequest(request: MarkSessionRequest): MarkSessionRequest {
  return {
    category: request.category,
    period: request.period,
    genre: request.genre,
    country: request.category === Category.Anime ? null : request.country,
  };
}

/**
 * Returns the key of a filter combination. Each combination keeps its own unfinished session. The
 * view is not part of the key, so a view change never creates a session.
 */
export function markSessionFilterKey(request: MarkSessionRequest): string {
  const { category, period, genre, country } = normalizeMarkSessionRequest(request);

  return [category, period, genre ?? '', country ?? ''].join('|');
}
