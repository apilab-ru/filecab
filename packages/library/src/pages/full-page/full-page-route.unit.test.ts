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
  };
}

describe('full-page route', () => {
  it('reads the screen and the category', () => {
    expect(readFullPageRoute(matchesOf('/catalog/films'), true)).toEqual({
      mode: LibraryMode.Catalog,
      category: Category.Films,
    });
    expect(readFullPageRoute(matchesOf('/library/tv'), true)).toEqual({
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
    expect(readFullPageRoute(matchesOf('/u/anna/films'), true)).toEqual({
      mode: LibraryMode.Library,
      category: Category.Films,
      username: 'anna',
    });
    expect(readFullPageRoute(matchesOf('/u/anna'), true)).toEqual({
      mode: LibraryMode.Library,
      category: Category.Anime,
      username: 'anna',
    });
    expect(readFullPageRoute(matchesOf('/u/anna/films'), false).username).toBeUndefined();
  });
});
