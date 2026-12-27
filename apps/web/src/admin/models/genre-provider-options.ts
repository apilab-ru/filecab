import { CatalogProvider } from '@filecab/contracts';

export const GENRE_PROVIDER_OPTIONS = [
  { value: CatalogProvider.Tmdb, label: 'TMDB' },
  { value: CatalogProvider.Kinopoisk, label: 'Kinopoisk' },
  { value: CatalogProvider.Smotret, label: 'Smotret' },
];

/** Providers with a genre list reader on the server. Only they can refresh their genres. */
export const GENRE_REFRESH_PROVIDER_OPTIONS = GENRE_PROVIDER_OPTIONS.filter(
  ({ value }) => value === CatalogProvider.Tmdb,
);
