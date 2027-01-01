import {
  ApiErrorCode,
  CatalogProvider,
  Category,
  Format,
  Granularity,
  Locale,
  ReleaseState,
  TMDB_IMAGE_HOST,
  descriptionsFrom,
  mergeCatalogSnapshots,
  normalizeEpisodeTotal,
  storedPosterPath,
  titlesFrom,
  type Descriptions,
  type ProviderReference,
  type Snapshot,
} from '@filecab/contracts';
import { ApiException } from '../http/api-error';
import { unchangedRatings } from './unchanged-ratings';
import { alternativeTitlesFrom } from './alternative-titles';
import type { CatalogFeatureFields, CatalogMergeContext } from './catalog-observe-options';
import type { TmdbDetailDto, TmdbRowDto, TmdbTranslationDto } from './tmdb.dto';
import { TMDB_ANIME_KEYWORD, TMDB_PROVIDER, TmdbKind, TmdbRejectionReason } from './tmdb.models';

/** The genre Animation of films and series. */
const ANIMATION_GENRE = 16;

const JAPANESE = 'ja';

/** A poster file name that is safe to put in an image URL. */
const POSTER_PATH = /^\/[A-Za-z0-9]+\.(jpg|png)$/;

const POSTER_SIZE = 'w342';

/** An image path of any size on the TMDB image origin. The group is the file path. */
const SIZED_POSTER_PATH = /^\/t\/p\/[^/]+(\/[^/]+)$/;

const IMDB_ID = /^tt\d+$/;

/** The region of the preferred translation of each app locale. */
const REGIONS: Readonly<Record<Locale, string>> = { [Locale.En]: 'US', [Locale.Ru]: 'RU' };

/** Language codes of TMDB that are not ISO 639 codes. Null means that no language is known. */
const LANGUAGE_ALIASES: Readonly<Record<string, string | null>> = { cn: 'yue', xx: null };

/** Longer other names are left out. A title search sends at most this many characters. */
const MAX_ALTERNATIVE_TITLE_LENGTH = 200;

const CATEGORIES: Readonly<Record<TmdbKind, Category>> = {
  [TmdbKind.Movie]: Category.Films,
  [TmdbKind.Tv]: Category.Tv,
};

const GRANULARITIES: Readonly<Record<TmdbKind, Granularity>> = {
  [TmdbKind.Movie]: Granularity.Film,
  [TmdbKind.Tv]: Granularity.Series,
};

const FORMATS: Readonly<Record<TmdbKind, Format>> = {
  [TmdbKind.Movie]: Format.Movie,
  [TmdbKind.Tv]: Format.TvSeries,
};

const ANIMATION_FORMATS: Readonly<Record<TmdbKind, Format>> = {
  [TmdbKind.Movie]: Format.Cartoon,
  [TmdbKind.Tv]: Format.AnimatedSeries,
};

/** The TV states that end a series. */
const ENDED_STATUSES = new Set(['Ended', 'Canceled']);

/** The TV states of a series that is on air after its first air date. */
const RUNNING_STATUSES = new Set(['Returning Series', 'In Production', 'Pilot']);

const REJECTION_MESSAGES: Readonly<Record<TmdbRejectionReason, string>> = {
  [TmdbRejectionReason.Anime]: 'TMDB anime records are not in the catalog scope',
  [TmdbRejectionReason.Adult]: 'TMDB adult records are not in the catalog scope',
};

/** Reports a valid TMDB record that the catalog does not accept. */
export class TmdbRejectionError extends ApiException {
  constructor(readonly reason: TmdbRejectionReason) {
    super(400, ApiErrorCode.ValidationError, REJECTION_MESSAGES[reason]);
  }
}

/** A TMDB record in the form that the identity service stores. */
export interface NormalizedTmdbTitle {
  category: Category;
  granularity: Granularity;
  snapshot: Snapshot;
  alternativeTitles: string[];
  popularity: number | null;
  features: CatalogFeatureFields;
}

/** Builds the reference ID of a TMDB record. TMDB uses the same numbers for both kinds. */
export function tmdbReferenceId(kind: TmdbKind, id: number): string {
  return `${kind}/${id}`;
}

/** Returns the year of a TMDB date, or null for an empty or invalid date. */
export function yearOfTmdbDate(date: string | null | undefined): number | null {
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(date ?? '');

  if (!match || Number.isNaN(Date.parse(match[0]))) return null;

  return Number(match[1]) || null;
}

/** Returns a TMDB date that exists in the calendar, or null. */
export function validTmdbDate(date: string | null | undefined): string | null {
  if (yearOfTmdbDate(date) === null) return null;

  return new Date(date!).toISOString().startsWith(date!) ? date! : null;
}

/** Returns the release state of a series, or undefined when TMDB does not tell it. */
function releaseStateOf(
  { status, first_air_date: firstAirDate }: TmdbDetailDto,
  now: Date,
): ReleaseState | undefined {
  if (!status) return undefined;

  if (ENDED_STATUSES.has(status)) return ReleaseState.Complete;

  const date = validTmdbDate(firstAirDate);
  const aired = date !== null && date <= now.toISOString().slice(0, 10);

  if (status === 'Planned' || !aired) return ReleaseState.Announced;

  return RUNNING_STATUSES.has(status) ? ReleaseState.Airing : undefined;
}

/** Returns the quick marking fields of a detail. A missing value is absent. */
export function tmdbFeatureFields(
  kind: TmdbKind,
  detail: TmdbDetailDto,
  now: Date,
): CatalogFeatureFields {
  const film = kind === TmdbKind.Movie;
  const date = validTmdbDate(film ? detail.release_date : detail.first_air_date);
  const releaseState = film ? undefined : releaseStateOf(detail, now);
  const collection = film ? detail.belongs_to_collection?.id : undefined;
  const countries = (detail.production_countries ?? []).flatMap(
    ({ iso_3166_1 }) => iso_3166_1 || [],
  );

  return {
    ...(Number.isInteger(detail.vote_count) ? { tmdbVotes: detail.vote_count! } : {}),
    ...(releaseState ? { releaseState } : {}),
    ...(collection ? { franchise: `tmdb-collection:${collection}` } : {}),
    ...(countries.length ? { productionCountries: [...new Set(countries)] } : {}),
    ...(date ? { releaseDate: new Date(date) } : {}),
  };
}

/** Builds the only permitted poster link of a TMDB file path, or null for an unsafe path. */
function tmdbPosterUrl(filePath: string | null | undefined, imageOrigin: string): string | null {
  return POSTER_PATH.test(filePath ?? '')
    ? new URL(`/t/p/${POSTER_SIZE}${filePath}`, imageOrigin).href
    : null;
}

/**
 * Changes a TMDB image link of another provider to the permitted size. The poster service
 * accepts no other size. A link without a permitted file name gives null.
 */
export function normalizeTmdbImageUrl(link: string): string | null {
  return tmdbPosterUrl(
    SIZED_POSTER_PATH.exec(new URL(link).pathname)?.[1],
    `https://${TMDB_IMAGE_HOST}`,
  );
}

/** Tells whether the genres and the original language identify anime. */
function isJapaneseAnimation(
  genres: readonly number[],
  language: string | null | undefined,
): boolean {
  return genres.includes(ANIMATION_GENRE) && language === JAPANESE;
}

/** Tells whether a search row is already known to be out of scope, without its detail. */
export function isRejectedRow(row: TmdbRowDto): boolean {
  return row.adult === true || isJapaneseAnimation(row.genre_ids ?? [], row.original_language);
}

/** Returns the reason to reject a record, or null for an accepted record. */
function rejectionReason(detail: TmdbDetailDto): TmdbRejectionReason | null {
  const genres = detail.genres.map(({ id }) => id);
  const keywords = [...(detail.keywords.keywords ?? []), ...(detail.keywords.results ?? [])];

  if (
    isJapaneseAnimation(genres, detail.original_language) ||
    keywords.some(({ id }) => id === TMDB_ANIME_KEYWORD)
  )
    return TmdbRejectionReason.Anime;

  return detail.adult ? TmdbRejectionReason.Adult : null;
}

/** Selects the translation of a locale: the entry of its main region, else another entry. */
function translationOf(detail: TmdbDetailDto, locale: Locale): TmdbTranslationDto | undefined {
  const entries = detail.translations.translations.filter(({ iso_639_1 }) => iso_639_1 === locale);

  return entries.find(({ iso_3166_1 }) => iso_3166_1 === REGIONS[locale]) ?? entries[0];
}

/** Returns the language key of the original title, or null when the snapshot does not keep it. */
function originalLanguage(detail: TmdbDetailDto): string | null {
  const code = detail.original_language?.trim().toLowerCase();

  if (!code || code === Locale.En) return null;

  return code in LANGUAGE_ALIASES ? LANGUAGE_ALIASES[code]! : code;
}

/**
 * Builds the titles. An English title falls back to the `en-US` detail. A Russian title falls
 * back only to the original title of a Russian record. The first title of a language stays.
 */
function titlesOf(detail: TmdbDetailDto): Snapshot['titles'] {
  const english = translationOf(detail, Locale.En)?.data;
  const russian = translationOf(detail, Locale.Ru)?.data;
  const original = originalLanguage(detail);

  return titlesFrom([
    { text: english?.title ?? english?.name ?? '', language: Locale.En },
    { text: detail.title ?? detail.name ?? '', language: Locale.En },
    { text: russian?.title ?? russian?.name ?? '', language: Locale.Ru },
    ...(original
      ? [{ text: detail.original_title ?? detail.original_name ?? '', language: original }]
      : []),
  ]);
}

/** Builds the descriptions with the same fallback as the titles. */
function descriptionsOf(detail: TmdbDetailDto): Descriptions {
  return descriptionsFrom([
    { text: translationOf(detail, Locale.En)?.data.overview ?? '', language: Locale.En },
    { text: detail.overview ?? '', language: Locale.En },
    { text: translationOf(detail, Locale.Ru)?.data.overview ?? '', language: Locale.Ru },
  ]);
}

/**
 * Returns the other names of a record. The names of the main regions come first, because the
 * catalog keeps a limited number of names.
 */
function alternativeTitlesOf(detail: TmdbDetailDto, titles: Snapshot['titles']): string[] {
  const names = [
    ...(detail.alternative_titles?.titles ?? []),
    ...(detail.alternative_titles?.results ?? []),
  ].filter(({ title }) => (title?.trim().length ?? 0) <= MAX_ALTERNATIVE_TITLE_LENGTH);
  const isMain = (region?: string | null) => Object.values(REGIONS).includes(region ?? '');

  return alternativeTitlesFrom(
    [
      ...names.filter((name) => isMain(name.iso_3166_1)),
      ...names.filter((name) => !isMain(name.iso_3166_1)),
    ].map(({ title }) => title),
    titles,
  );
}

/** Returns the TMDB score. A record without votes has no score. */
function ratingsOf(
  { vote_average: value, vote_count: votes }: TmdbDetailDto,
  source: string,
  retrievedAt: string,
): Snapshot['providerRatings'] {
  if (!votes || votes < 0 || !value || value < 0 || value > 10) return [];

  return [{ value, scale: 10, provenance: { source, retrievedAt, verified: true } }];
}

/** Converts a TMDB detail to a snapshot. Throws `TmdbRejectionError` for anime and adult records. */
export function normalizeTmdbDetail(
  kind: TmdbKind,
  detail: TmdbDetailDto,
  imageOrigin: string,
  fetchedAt: Date,
): NormalizedTmdbTitle {
  const reason = rejectionReason(detail);

  if (reason) throw new TmdbRejectionError(reason);

  const id = tmdbReferenceId(kind, detail.id);
  const references: ProviderReference[] = [{ source: TMDB_PROVIDER, id }];
  const imdb = detail.external_ids.imdb_id?.trim() ?? '';

  if (IMDB_ID.test(imdb)) references.push({ source: 'imdb', id: imdb });

  const titles = titlesOf(detail);
  const animated = detail.genres.some((genre) => genre.id === ANIMATION_GENRE);

  return {
    category: CATEGORIES[kind],
    granularity: GRANULARITIES[kind],
    alternativeTitles: alternativeTitlesOf(detail, titles),
    popularity: detail.popularity ?? null,
    features: tmdbFeatureFields(kind, detail, fetchedAt),
    snapshot: {
      titles,
      descriptions: descriptionsOf(detail),
      descriptionSources: null,
      posterUrl: tmdbPosterUrl(detail.poster_path, imageOrigin),
      // The stored file path needs the catalog ID, so `mergeTmdbSnapshot` adds it.
      posterUrlRu: null,
      year: yearOfTmdbDate(kind === TmdbKind.Movie ? detail.release_date : detail.first_air_date),
      genres: [...new Set(detail.genres.map((genre) => `provider:${TMDB_PROVIDER}:${genre.id}`))],
      format: (animated ? ANIMATION_FORMATS : FORMATS)[kind],
      episodeCount: kind === TmdbKind.Tv ? normalizeEpisodeTotal(detail.number_of_episodes) : null,
      availableEpisodeCount: null,
      providerRatings: ratingsOf(
        detail,
        `https://www.themoviedb.org/${id}`,
        fetchedAt.toISOString(),
      ),
      references,
    },
  };
}

/** Tells whether a stored snapshot has Kinopoisk data. */
export function hasKinopoiskData(snapshot: Snapshot): boolean {
  return snapshot.references.some(({ source }) => source === CatalogProvider.Kinopoisk);
}

/**
 * Joins a TMDB record with its stored item. A Kinopoisk item keeps its Russian texts, year,
 * genres and Russian poster link. See specs/integration-tmdb-spec.md#match-with-stored-kinopoisk-items.
 */
export function mergeTmdbSnapshot(
  stored: Snapshot | null,
  incoming: Snapshot,
  catalogId: string,
  { fetchedAt }: Pick<CatalogMergeContext, 'fetchedAt'>,
): Snapshot {
  const fresh: Snapshot = {
    ...incoming,
    posterUrlRu: incoming.posterUrl ? storedPosterPath(catalogId) : null,
    providerRatings: stored ? unchangedRatings(stored, incoming) : incoming.providerRatings,
  };

  if (!stored) return fresh;

  const isTmdb = ({ source }: ProviderReference) => source === TMDB_PROVIDER;
  const known = stored.references.filter(isTmdb);
  const reference = incoming.references.find(isTmdb);

  // An IMDb match can find the item of another TMDB record. The two records stay separate. An
  // item that already has the incoming reference is a match, also when it has a second one.
  if (known.length && !known.some(({ id }) => id === reference?.id))
    throw new ApiException(409, ApiErrorCode.Conflict, 'Catalog identity conflicts');

  if (!hasKinopoiskData(stored)) {
    const genres = incoming.genres.length ? incoming.genres : stored.genres;

    return { ...mergeCatalogSnapshots(stored, fresh), genres };
  }

  const { ru, ...otherDescriptions } = incoming.descriptions;
  const merged = mergeCatalogSnapshots(stored, {
    ...fresh,
    descriptions: ru && !stored.descriptions.ru ? incoming.descriptions : otherDescriptions,
  });

  return {
    ...merged,
    titles: {
      ...incoming.titles,
      ...stored.titles,
      ...(incoming.titles.en ? { en: incoming.titles.en } : {}),
    },
    year: stored.year ?? incoming.year,
    genres: stored.genres.length ? stored.genres : incoming.genres,
    format: stored.format ?? incoming.format,
    // Kinopoisk gives no episode total. After the first TMDB read, the stored total is from TMDB.
    episodeCount: fetchedAt ? merged.episodeCount : (stored.episodeCount ?? incoming.episodeCount),
  };
}
