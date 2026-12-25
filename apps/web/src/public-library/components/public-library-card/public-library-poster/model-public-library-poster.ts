import type { PosterLinks } from '@filecab/contracts';

/** Supplies the poster links of one place, or nothing for an empty place. */
export interface PublicLibraryPosterProps {
  poster: PosterLinks | undefined;
}
