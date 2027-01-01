import { useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import type { Category } from '@filecab/contracts';
import { carriedParameters } from '../../domain/library-route';
import { LibraryLayout } from '../../models/library-layout';
import { LibraryMode } from '../../models/library-mode';
import { FULL_PAGE_PATTERNS, readFullPageRoute } from './full-page-route';

/**
 * Reads the full-page screen, category, public library and layout from the route. Moves between
 * the screens and keeps the parameters that the next screen supports.
 */
export function useFullPageRoute(
  publicEnabled: boolean,
  adminEnabled: boolean,
  featureModes: readonly LibraryMode[] = [],
) {
  const [parameters, setParameters] = useSearchParams();
  const routerNavigate = useNavigate();
  const { mode, category, username, publicLibraries, admin } = readFullPageRoute(
    {
      screen: useMatch(FULL_PAGE_PATTERNS.screen),
      settings: useMatch(FULL_PAGE_PATTERNS.settings),
      publicLibrary: useMatch(FULL_PAGE_PATTERNS.publicLibrary),
      publicCategory: useMatch(FULL_PAGE_PATTERNS.publicCategory),
      publicLibraries: useMatch(FULL_PAGE_PATTERNS.publicLibraries),
      admin: useMatch(FULL_PAGE_PATTERNS.admin),
    },
    publicEnabled,
    adminEnabled,
    featureModes,
  );
  const publicMode = username !== undefined || publicLibraries;
  const layout =
    parameters.get('view') === LibraryLayout.List ? LibraryLayout.List : LibraryLayout.Grid;

  const setLayout = (value: LibraryLayout) => {
    const next = new URLSearchParams(parameters);
    next.set('view', value);
    setParameters(next, { replace: true });
  };

  const navigate = (nextCategory: Category, nextMode: LibraryMode, inPublic = false) => {
    // The admin panel is no workspace screen, so every screen is a move from it.
    if (!admin && nextCategory === category && nextMode === mode && inPublic === publicMode) return;

    if (nextMode === LibraryMode.Settings) {
      routerNavigate('/settings');

      return;
    }

    // Keep the layout and the filters that the next screen supports. See LIB-06.
    // The search of the public libraries finds usernames, not titles, so it does not move.
    const kept = publicLibraries ? '' : carriedParameters(parameters, mode, nextMode).toString();
    const search = kept ? `?${kept}` : '';

    if (inPublic && username !== undefined) {
      routerNavigate(`/u/${encodeURIComponent(username)}/${nextCategory}${search}`);

      return;
    }

    routerNavigate(`/${nextMode}/${nextCategory}${search}`);
  };

  return {
    mode,
    category,
    username,
    publicLibraries,
    publicMode,
    admin,
    layout,
    setLayout,
    navigate,
    open: routerNavigate,
  };
}
