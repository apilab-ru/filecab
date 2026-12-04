import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { genreLabelFor } from '@filecab/contracts';
import { currentGenres, loadGenres, subscribeGenres } from '../domain/genre-list';
import { useInterfacePreferences } from './use-interface-preferences';
import { useWorkspace } from './use-workspace';

/**
 * Returns a function that gives the label of a genre key in the interface language. It loads the
 * genre list on first use. Until a list is available, a genre shows its key.
 */
export function useGenreLabel(): (key: string) => string {
  const { origin } = useWorkspace();
  const { locale } = useInterfacePreferences();
  const genres = useSyncExternalStore(subscribeGenres, currentGenres);

  useEffect(() => loadGenres(origin), [origin]);

  return useCallback((key: string) => genreLabelFor(key, genres, locale), [genres, locale]);
}
