import { usePosterSource } from '../../poster/use-poster-source';
import type { PosterImageProps } from './model-poster-image';

/** Shows the decorative poster of a title, or the fallback without artwork. */
export function PosterImage({ snapshot, className, fallback, draggable }: PosterImageProps) {
  const poster = usePosterSource(snapshot ?? undefined);

  if (!poster.src) return fallback;

  return (
    <img
      key={poster.imageKey}
      className={className}
      src={poster.src}
      alt=""
      draggable={draggable}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={poster.onError}
    />
  );
}
