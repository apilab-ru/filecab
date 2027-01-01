import type { LibraryMode } from '../../models/library-mode';

/** Supplies the open screen and the destinations of the full-page navigation. */
export interface FullPageNavigationProps {
  /** Shows the navigation as the bottom tab bar of the mobile layout. */
  mobile: boolean;
  mode: LibraryMode;
  /** Marks Users as the open screen instead of a library screen. */
  publicMode: boolean;
  /** Opens a screen of the workspace. */
  onNavigate: (mode: LibraryMode) => void;
  /** Opens a route outside the workspace screens. */
  onOpen: (path: string) => void;
  /** The home page route. With it, the navigation shows Home. */
  homePath?: string;
  /** The public libraries route. With it, the navigation shows Users. */
  publicLibrariesPath?: string;
  /** Marks Admin as the open screen instead of a library screen. */
  adminMode?: boolean;
  /** The admin panel route. With it, the navigation shows Admin. */
  adminPath?: string;
  /** The workspace screens before the separator, in their order. Settings follows the separator. */
  modes: LibraryMode[];
}
