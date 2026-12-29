import { PosterImage } from '../../../components/poster-image/poster-image';
import type { FranchisePosterProps } from './model-franchise-poster';
import './franchise-poster.scss';

/** Shows the small decorative poster of the group panel, or an empty tile without artwork. */
export function FranchisePoster({ snapshot }: FranchisePosterProps) {
  return (
    <PosterImage
      snapshot={snapshot}
      className="franchise-poster"
      fallback={<span className="franchise-poster" aria-hidden="true" />}
    />
  );
}
