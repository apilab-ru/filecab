import { isStoredPosterPath, storedPosterPath } from '@filecab/contracts';
import {
  PosterMode,
  PosterResolveStatus,
  type PosterResolution,
  type PosterSelection,
  type PosterSnapshot,
} from './models/poster';

const NO_POSTER: PosterSelection = { link: null, attempt: 0 };

/** Reads the catalog ID from a stored file path, or null for every other link. */
export function storedPosterId(link: string): string | null {
  if (!isStoredPosterPath(link)) return null;

  const id = link.slice(storedPosterPath('').lastIndexOf('/') + 1, link.lastIndexOf('.'));

  return id && storedPosterPath(id) === link ? id : null;
}

/** Adds the API origin to a stored file path. All other links are absolute. */
export function posterSrc(origin: string, link: string): string {
  return isStoredPosterPath(link) ? `${origin}${link}` : link;
}

/**
 * Selects the link to load: the link of the mode, then the other link one time, then nothing.
 * A resolved link replaces its stored file path. A failed stored path waits for its resolve
 * request and then loads one more time. While the resolve waits for its repeat, the other link
 * shows.
 */
export function selectPoster(
  snapshot: PosterSnapshot | undefined,
  mode: PosterMode | null,
  resolutions: Readonly<Record<string, PosterResolution>>,
  failures: Readonly<Record<string, number>>,
): PosterSelection {
  if (!snapshot) return NO_POSTER;

  const global = snapshot.posterUrl;
  const russian = snapshot.posterUrlRu ?? null;

  // Two different links need the mode. It is unknown only until the first effect.
  if (mode === null && global && russian && global !== russian) return NO_POSTER;

  const ordered = mode === PosterMode.Russia ? [russian, global] : [global, russian];

  for (const original of ordered) {
    if (!original) continue;

    const id = storedPosterId(original);
    const resolution = id ? resolutions[id] : undefined;
    const link = resolution?.status === PosterResolveStatus.Resolved ? resolution.link : original;
    const failed = failures[link] ?? 0;

    if (!failed) return { link, attempt: 0 };

    if (!isStoredPosterPath(link)) continue;

    if (resolution?.status === PosterResolveStatus.Unavailable) return NO_POSTER;

    if (failed === 1) {
      if (resolution?.status === PosterResolveStatus.Resolved) return { link, attempt: 1 };

      // The first request is short. A queued or a failed resolve shows the other link.
      if (!resolution || resolution.status === PosterResolveStatus.Pending) return NO_POSTER;
    }
  }

  return NO_POSTER;
}
