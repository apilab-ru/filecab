import type { Genre, GenreResponse } from '@filecab/contracts';
import { catalogRead } from './catalog-client';

/** Keeps the last genre list, so that genre labels show offline and before the request ends. */
const STORAGE_KEY = 'filecab-genres';

const listeners = new Set<() => void>();

/** Origins whose genre list this session has requested or is requesting. */
const requested = new Set<string>();

let genres: ReadonlyMap<string, Genre> = storedGenres();

/** Indexes a genre list by genre key. */
function byKey(list: Genre[]): ReadonlyMap<string, Genre> {
  return new Map(list.map((genre) => [genre.key, genre]));
}

/** Reads the stored genre list. Missing or damaged data gives an empty list. */
function storedGenres(): ReadonlyMap<string, Genre> {
  try {
    const value: unknown = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '[]');

    return Array.isArray(value) ? byKey(value as Genre[]) : new Map();
  } catch {
    return new Map();
  }
}

/**
 * Reads the public genre list of the origin once per session and stores it. A failed request
 * keeps the stored list, and the next call tries again.
 */
export function loadGenres(origin: string): void {
  if (requested.has(origin)) return;

  requested.add(origin);
  catalogRead<GenreResponse>(origin, 'genres', new AbortController().signal)
    .then((response) => {
      genres = byKey(response.genres);
      try {
        globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(response.genres));
      } catch {
        // A full or blocked storage keeps the list only for this session.
      }
      listeners.forEach((listener) => listener());
    })
    .catch(() => {
      requested.delete(origin);
    });
}

/** Calls the listener after the genre list changes. Returns the function that stops it. */
export function subscribeGenres(listener: () => void): () => void {
  listeners.add(listener);

  return () => listeners.delete(listener);
}

/** Returns the current genre list by key. */
export function currentGenres(): ReadonlyMap<string, Genre> {
  return genres;
}
