import { Locale } from '@filecab/contracts';
import type { CatalogGenreAdapter } from './catalog-genre.service';
import type { TmdbClient } from './tmdb.client';
import { TMDB_PROVIDER, TmdbKind } from './tmdb.models';

/** The TMDB language of each interface locale. */
const TMDB_LANGUAGES: Readonly<Record<Locale, string>> = {
  [Locale.En]: 'en-US',
  [Locale.Ru]: 'ru-RU',
};

/**
 * The curated crosswalk of the film and TV genre IDs to internal genre keys. It matches the
 * migration `20261224010000_map_tmdb_genres`. The key `\u0441artoon` starts with a Cyrillic
 * letter, as in the seeded genre.
 */
const TMDB_GENRE_KEYS: ReadonlyMap<string, string> = new Map([
  ['12', 'adventure'],
  ['14', 'fantasy'],
  ['16', '\u0441artoon'],
  ['18', 'drama'],
  ['27', 'horror'],
  ['28', 'action-battle'],
  ['35', 'comedy'],
  ['36', 'histori'],
  ['37', 'western'],
  ['53', 'thriller'],
  ['80', 'crime'],
  ['99', 'documentary'],
  ['878', 'sci-fi'],
  ['9648', 'detective'],
  ['10402', 'music'],
  ['10749', 'romance'],
  ['10751', 'family'],
  ['10752', 'military'],
  ['10759', 'action'],
  ['10762', 'kids'],
  ['10763', 'news'],
  ['10764', 'reality-show'],
  ['10765', 'fantasy'],
  ['10766', 'opera'],
  ['10767', 'talk-show'],
  ['10768', 'military'],
  ['10770', 'telefilm'],
]);

/** Supplies the film and TV genre dictionaries of TMDB as one list of the namespace `tmdb`. */
export class TmdbGenreAdapter implements CatalogGenreAdapter {
  readonly provider = TMDB_PROVIDER;
  readonly namespace = TMDB_PROVIDER;
  readonly canonicalMappings = TMDB_GENRE_KEYS;

  constructor(private readonly client: TmdbClient) {}

  /** Reads both lists and merges them by ID. An ID of both lists has the same meaning. */
  async fetchGenres(locale: Locale, signal: AbortSignal, maxResponseBytes: number) {
    // A failure of one list cancels the request of the other one.
    const failed = new AbortController();
    const limits = { signal: AbortSignal.any([signal, failed.signal]), maxResponseBytes };
    const lists = await Promise.all(
      Object.values(TmdbKind).map((kind) =>
        this.client.genres(kind, TMDB_LANGUAGES[locale], limits).catch((error: unknown) => {
          failed.abort();
          throw error;
        }),
      ),
    );
    const names = new Map(lists.flatMap(({ genres }) => genres.map(({ id, name }) => [id, name])));

    return {
      schemaVersion: 1,
      genres: [...names].map(([id, text]) => ({
        externalId: String(id),
        labels: [{ language: locale, text }],
      })),
    };
  }
}
