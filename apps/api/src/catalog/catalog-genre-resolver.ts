import * as Sentry from '@sentry/nestjs';
import type { PrismaClient } from '../generated/prisma/client';

const PROVIDER_KEY = /^provider:([^:]+):(.+)$/;

const CACHE_TTL_MS = 10 * 60 * 1000;

/** Drops or merges provider genre IDs before the mapping lookup. */
interface ProviderGenreRules {
  ignored: ReadonlySet<string>;
  convert: Readonly<Record<string, string>>;
}

const PROVIDER_GENRE_RULES: Readonly<Record<string, ProviderGenreRules>> = {
  smotret: {
    // Award winners and adult cast describe a title, not its genre.
    ignored: new Set(['46', '50']),
    convert: {
      '54': '17', // Martial arts subgenre → martial arts
      '74': '22', // Romantic subtext → romance
      '77': '30', // Team sports → sports
      '79': '11', // Games → game
    },
  },
  kinopoisk: {
    // A ceremony is a broadcast format, not a genre.
    ignored: new Set(['церемония']),
    convert: {},
  },
};

const NO_RULES: ProviderGenreRules = { ignored: new Set(), convert: {} };

/** Builds the lookup key of one provider genre mapping. */
function mappingKey(namespace: string, externalId: string): string {
  return `${namespace}\u0000${externalId}`;
}

/** Describes one provider genre that has no internal mapping. */
interface UnmappedGenre {
  externalId: string;
  providerId: string;
}

/**
 * Replaces provider genre keys in catalog snapshots with internal genre keys from `GenreMapping`.
 * Internal keys pass through. An unmapped provider genre is removed and reported once.
 */
export class CatalogGenreResolver {
  private cache: { loadedAt: number; genres: Map<string, string> } | null = null;
  private loading: Promise<Map<string, string>> | null = null;
  private readonly reported = new Set<string>();

  constructor(
    private readonly database: PrismaClient,
    private readonly now: () => number = Date.now,
  ) {}

  /** Returns the internal genre keys of the snapshot genre keys without duplicates. */
  async resolve(genres: string[]): Promise<string[]> {
    if (!genres.some((key) => PROVIDER_KEY.test(key))) return genres;

    return (await this.prepare())(genres);
  }

  /**
   * Loads the mappings and returns a resolver that sends no query. Call it before a database
   * transaction: a query inside one waits for a second connection of the pool.
   */
  async prepare(): Promise<(genres: string[]) => string[]> {
    const mapped = await this.mappings();

    return (genres) => this.replace(genres, mapped);
  }

  /** Replaces the provider keys with internal keys and reports the unmapped genres. */
  private replace(genres: string[], mapped: ReadonlyMap<string, string>): string[] {
    if (!genres.some((key) => PROVIDER_KEY.test(key))) return genres;

    const resolved = new Set<string>();
    const unmapped = new Map<string, UnmappedGenre[]>();

    for (const key of genres) {
      const match = PROVIDER_KEY.exec(key);

      if (!match) {
        resolved.add(key);
        continue;
      }

      const [, namespace, providerId] = match as unknown as [string, string, string];
      const rules = PROVIDER_GENRE_RULES[namespace] ?? NO_RULES;

      if (rules.ignored.has(providerId)) continue;

      const externalId = rules.convert[providerId] ?? providerId;
      const internal = mapped.get(mappingKey(namespace, externalId));

      if (internal) {
        resolved.add(internal);
        continue;
      }

      unmapped.set(namespace, [...(unmapped.get(namespace) ?? []), { externalId, providerId }]);
    }

    for (const [namespace, genres] of unmapped) this.report(namespace, genres);

    return [...resolved];
  }

  /** Returns the internal genre key of each provider mapping. Parallel calls share one load. */
  private async mappings(): Promise<Map<string, string>> {
    if (this.cache && this.now() - this.cache.loadedAt < CACHE_TTL_MS) return this.cache.genres;

    this.loading ??= this.load().finally(() => {
      this.loading = null;
    });

    return this.loading;
  }

  /** Reads all mappings and starts a new cache period. */
  private async load(): Promise<Map<string, string>> {
    const rows = await this.database.genreMapping.findMany({ include: { genre: true } });
    const genres = new Map(
      rows.map(({ namespace, externalId, genre }) => [
        mappingKey(namespace, externalId),
        genre.key,
      ]),
    );
    this.cache = { loadedAt: this.now(), genres };

    return genres;
  }

  /** Reports new unmapped genres of one provider in one event, so that an operator can map them. */
  private report(namespace: string, genres: UnmappedGenre[]): void {
    const fresh = genres.filter(
      ({ externalId }) => !this.reported.has(mappingKey(namespace, externalId)),
    );

    if (!fresh.length) return;

    fresh.forEach(({ externalId }) => this.reported.add(mappingKey(namespace, externalId)));
    Sentry.withScope((scope) => {
      scope.setLevel('warning');
      scope.setTag('catalog.provider', namespace);
      // One issue per provider, while each event lists its own genres.
      scope.setFingerprint(['catalog-genre-mapping', namespace]);
      scope.setContext('unmappedGenres', {
        provider: namespace,
        count: fresh.length,
        genres: fresh.map(({ externalId, providerId }) => ({
          externalId,
          ...(providerId === externalId ? {} : { providerId }),
        })),
      });
      Sentry.captureMessage(
        `Catalog genres have no mapping for provider ${namespace}: ${fresh
          .map(({ externalId }) => externalId)
          .join('; ')}`,
      );
    });
  }
}
