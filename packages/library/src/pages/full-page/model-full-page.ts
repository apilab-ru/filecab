import type { Category } from '@filecab/contracts';
import type { ReactNode } from 'react';
import type { LibraryMode } from '../../models/library-mode';

/** Supplies full-page assets and the persistent library adapter. */
export interface FullPageProps {
  iconUrl?: string;
  children?: ReactNode;
  renderLibrary?: (category: Category) => ReactNode;
  /** Renders the public library of `/u/:username`. Without it, the route is not available. */
  renderPublicLibrary?: (username: string, category: Category) => ReactNode;
  /** The public libraries page of `/public-libs`. Without it, the route is not available. */
  publicLibraries?: ReactNode;
  /** The title counts of the public library tabs. They are missing while the library loads. */
  publicCounts?: Partial<Record<Category, number>>;
  /** The home page route. With it, the navigation shows Home. */
  homePath?: string;
  /** The public libraries route. With it, the navigation shows Users and public pages show Back. */
  publicLibrariesPath?: string;
  /** The admin panel of `/admin`. Without it, the route is not available. */
  admin?: ReactNode;
  /** The admin panel route. With it, the navigation shows Admin. */
  adminPath?: string;
  /** Adds screens and a category row menu. Only the website adds them. */
  feature?: FullPageFeature;
}

/**
 * A screen that a feature adds after Catalog. Its routes are `/{mode}/{category}`, and the library
 * content of `renderLibrary` shows it.
 */
export interface FullPageScreen {
  mode: LibraryMode;
  /** Hides the layout and share actions of the category row. */
  hidesViewActions?: boolean;
}

/** The open library screen that the menu of a feature reads. */
export interface FullPageMenuInput {
  mode: LibraryMode;
  category: Category;
}

/** Adds screens and a menu to the full page. */
export interface FullPageFeature {
  screens: FullPageScreen[];
  /** Renders the menu at the end of the category row of the own library screens. */
  renderMenu?: (input: FullPageMenuInput) => ReactNode;
}
