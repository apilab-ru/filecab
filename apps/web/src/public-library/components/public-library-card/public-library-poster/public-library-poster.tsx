import './public-library-poster.scss';

import { usePosterSource } from '@filecab/library';
import type { PublicLibraryPosterProps } from './model-public-library-poster';

/** Shows one poster place of a public library card. A place without a poster stays empty. */
export function PublicLibraryPoster({ poster }: PublicLibraryPosterProps) {
  const { src, imageKey, onError } = usePosterSource(poster);

  return (
    <span className="public-library-poster">
      {src && (
        <img
          key={imageKey}
          className="public-library-poster__image"
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={onError}
        />
      )}
    </span>
  );
}
