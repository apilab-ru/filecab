import type { ReactNode } from 'react';
import type { PosterSnapshot } from '../../poster/models/poster';

/** Configures the poster of a title. The caller supplies the styles and the fallback. */
export interface PosterImageProps {
  snapshot: PosterSnapshot | null | undefined;
  className: string;
  /** Shown while there is no artwork. */
  fallback: ReactNode;
  draggable?: boolean;
}
