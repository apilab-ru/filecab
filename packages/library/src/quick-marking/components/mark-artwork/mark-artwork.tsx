import { PosterImage } from '../../../components/poster-image/poster-image';
import type { MarkArtworkProps } from './model-mark-artwork';
import './mark-artwork.scss';

/** Shows the poster of a title, or the title text when there is no artwork. */
export function MarkArtwork({ snapshot, title }: MarkArtworkProps) {
  return (
    <PosterImage
      snapshot={snapshot}
      className="mark-artwork"
      draggable={false}
      fallback={
        <span className="mark-artwork mark-artwork--fallback" aria-hidden="true">
          <span className="mark-artwork__title">{title}</span>
        </span>
      }
    />
  );
}
