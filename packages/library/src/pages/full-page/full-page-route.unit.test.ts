import { describe, expect, it } from 'vitest';
import { matchPath } from 'react-router-dom';
import { Category } from '@filecab/contracts';
import { LibraryMode } from '../../models/library-mode';
import { FULL_PAGE_PATTERNS, readFullPageRoute, type FullPageMatches } from './full-page-route';

/** Matches a path against every full-page pattern, as the router does. */
function matchesOf(path: string): FullPageMatches {
  return {
    screen: matchPath(FULL_PAGE_PATTERNS.screen, path),
    settings: matchPath(FULL_PAGE_PATTERNS.settings, path),
    publicLibrary: matchPath(FULL_PAGE_PATTERNS.publicLibrary, path),
    publicCategory: matchPath(FULL_PAGE_PATTERNS.publicCategory, path),
    publicLibraries: matchPath(FULL_PAGE_PATTERNS.publicLibraries, path),
    admin: matchPath(FULL_PAGE_PATTERNS.admin, path),
  };
}

describe('full-page route', () => {
  it('reads the screen and the category', () => {
    expect(readFullPageRoute(matchesOf('/catalog/films'), true)).toMatchObject({
      mode: LibraryMode.Catalog,
      category: Category.Films,
    });
    expect(readFullPageRoute(matchesOf('/library/tv'), true)).toMatchObject({
      mode: LibraryMode.Library,
      category: Category.Tv,
    });
    expect(readFullPageRoute(matchesOf('/settings'), true).mode).toBe(LibraryMode.Settings);
  });

  it('selects Anime for an unknown or a missing category', () => {
    expect(readFullPageRoute(matchesOf('/catalog/books'), true).category).toBe(Category.Anime);
    expect(readFullPageRoute(matchesOf('/settings'), true).category).toBe(Category.Anime);
  });

  it('reads a public library only when the page supports it', () => {
    expect(readFullPageRoute(matchesOf('/u/anna/films'), true)).toMatchObject({
      mode: LibraryMode.Library,
      category: Category.Films,
      username: 'anna',
    });
    expect(readFullPageRoute(matchesOf('/u/anna'), true)).toMatchObject({
      mode: LibraryMode.Library,
      category: Category.Anime,
      username: 'anna',
    });
    expect(readFullPageRoute(matchesOf('/u/anna/films'), false).username).toBeUndefined();
  });

  it('opens the admin panel only when the page supports it', () => {
    expect(readFullPageRoute(matchesOf('/admin/imports'), true, true).admin).toBe(true);
    expect(readFullPageRoute(matchesOf('/admin'), true).admin).toBe(false);
  });

  it('opens the public libraries only when the page supports them', () => {
    expect(readFullPageRoute(matchesOf('/public-libs'), true).publicLibraries).toBe(true);
    expect(readFullPageRoute(matchesOf('/public-libs'), false).publicLibraries).toBe(false);
    expect(readFullPageRoute(matchesOf('/u/anna'), true).publicLibraries).toBe(false);
  });
});
