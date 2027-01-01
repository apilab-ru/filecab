import type { PathMatch } from 'react-router-dom';
import { Category } from '@filecab/contracts';
import { LibraryMode } from '../../models/library-mode';

/** The route patterns that the full page reads. */
export const FULL_PAGE_PATTERNS = {
  screen: '/:mode/:category',
  settings: '/settings',
  publicLibrary: '/u/:username',
  publicCategory: '/u/:username/:category',
  publicLibraries: '/public-libs',
  admin: '/admin/*',
} as const;

/** The match of each full-page route pattern, or null when the location does not match it. */
export type FullPageMatches = Record<keyof typeof FULL_PAGE_PATTERNS, PathMatch | null>;

/** The screen, the category and the public library owner that the full-page location selects. */
export interface FullPageRoute {
  mode: LibraryMode;
  category: Category;
  /** The owner of the open public library. It is missing outside a public library. */
  username?: string;
  /** The list of public libraries is open. */
  publicLibraries: boolean;
  /** The operator admin panel is open. */
  admin: boolean;
}

const CATEGORIES: string[] = Object.values(Category);

/**
 * Reads the full-page route from the pattern matches. Public library routes, the admin route and
 * the screens of a feature apply only when the page supports them. An unknown category selects
 * Anime.
 */
export function readFullPageRoute(
  matches: FullPageMatches,
  publicEnabled: boolean,
  adminEnabled = false,
  featureModes: readonly LibraryMode[] = [],
): FullPageRoute {
  const username = publicEnabled
    ? (matches.publicCategory ?? matches.publicLibrary)?.params.username
    : undefined;
  let mode = LibraryMode.Library;

  if (matches.settings) mode = LibraryMode.Settings;

  const screenMode = matches.screen?.params.mode;

  if (screenMode === LibraryMode.Catalog) mode = LibraryMode.Catalog;

  const featureMode = featureModes.find((value) => value === screenMode);

  if (featureMode) mode = featureMode;

  const routeCategory =
    username === undefined
      ? matches.screen?.params.category
      : matches.publicCategory?.params.category;
  const category =
    routeCategory !== undefined && CATEGORIES.includes(routeCategory)
      ? (routeCategory as Category)
      : Category.Anime;

  return {
    mode,
    category,
    username,
    publicLibraries: publicEnabled && matches.publicLibraries !== null,
    admin: adminEnabled && matches.admin !== null,
  };
}
