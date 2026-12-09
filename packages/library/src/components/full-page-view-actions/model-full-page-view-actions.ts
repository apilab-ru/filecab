import type { LibraryLayout } from '../../models/library-layout';

/** Supplies the selected layout and, in a public library, its owner. */
export interface FullPageViewActionsProps {
  layout: LibraryLayout;
  onLayoutChange: (layout: LibraryLayout) => void;
  /** The owner of the open public library. With it, the actions show Copy link. */
  username?: string;
}
