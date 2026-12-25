import { measureRequestPart } from '../instrumentation/request-timing';
import {
  ApiErrorCode,
  Category,
  Format,
  Granularity,
  Locale,
  descriptionsFrom,
  isTmdbImageUrl,
  referenceKey,
  russianPosterUrl,
  titlesFrom,
  type CatalogRecord,
  type CatalogSearchRequest,
  type CatalogSearchResponse,
  type CatalogProviderCapability,
  type ProviderReference,
  type Snapshot,
} from '@filecab/contracts';
import * as Sentry from '@sentry/nestjs';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ApiException } from '../http/api-error';
import { readLimitedBody } from '../http/read-limited-body';
import { alternativeTitlesFrom } from './alternative-titles';
import { fetchKinopoisk } from './kinopoisk-fetch';
import { CatalogIdentityService } from './catalog-identity.service';
import { isDayLimitBody, type KinopoiskDayBudget } from './kinopoisk-day-budget';
import { isIdentityConflict, reportRecordFailure } from './catalog-record-report';
import type { CatalogSearchAdapter } from './catalog-search.service';
import {
  KinopoiskMovieDto,
  KinopoiskMoviesResponseDto,
  KinopoiskCursorResponseDto,
} from './kinopoisk-dev.dto';
import { normalizeTmdbImageUrl } from './tmdb.normalization';
import { validationFields } from './validation-fields';

const TYPES: Record<Category.Films | Category.Tv, readonly string[]> = {
  [Category.Films]: ['movie', 'cartoon'],
  [Category.Tv]: ['tv-series', 'animated-series'],
};

const GRANULARITIES: Record<Category.Films | Category.Tv, Granularity> = {
  [Category.Films]: Granularity.Film,
  [Category.Tv]: Granularity.Series,
};

const FORMATS: Record<string, Format> = {
  movie: Format.Movie,
  cartoon: Format.Cartoon,
  'tv-series': Format.TvSeries,
  'animated-series': Format.AnimatedSeries,
};

const ORDERING: Record<string, readonly [string, string]> = {
  'year-asc': ['year', '1'],
  'year-desc': ['year', '-1'],
  'rating-desc': ['rating.kp', '-1'],
};

const TITLE_LANGUAGES: Record<string, string> = { EN: 'en', RU: 'ru' };

const CATALOG_PATHS = { [Category.Films]: 'film', [Category.Tv]: 'series' };

/** The kind that a TMDB ID starts with, for example `movie/603`. */
const TMDB_KINDS = { [Category.Films]: 'movie', [Category.Tv]: 'tv' };

/** Reads the kind and the number of a TMDB ID. */
const TMDB_ID = /^(movie|tv)\/([1-9]\d*)$/;

const KINOPOISK_UPSTREAM_PAGE_SIZE = 50;

const KINOPOISK_MAX_SCAN_PAGES = 20;

/**
 * A search reads at most this many more upstream pages to replace records with an identity
 * conflict. The day limit of Kinopoisk is small.
 */
const KINOPOISK_MAX_REPLACEMENT_PAGES = 3;

/** The schema diagnostic keeps at most this many characters of the rejected response. */
const RESPONSE_EXCERPT_LENGTH = 2000;

/**
 * Returns a trimmed JSON copy of the rejected response part: the list item of the first invalid
 * field (for example `docs.14` for `docs.14.names.0.name`), else the whole response.
 */
function responseExcerpt(value: unknown, fields: string[]): string {
  const [list, index] = fields[0]?.split('.') ?? [];
  let part = value;

  if (
    list &&
    index !== undefined &&
    /^\d+$/.test(index) &&
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as Record<string, unknown>)[list])
  )
    part = ((value as Record<string, unknown>)[list] as unknown[])[Number(index)];

  let text: string;
  try {
    text = JSON.stringify(part) ?? String(part);
  } catch {
    text = String(part);
  }

  return text.length > RESPONSE_EXCERPT_LENGTH
    ? `${text.slice(0, RESPONSE_EXCERPT_LENGTH)}…`
    : text;
}

/** Attaches schema diagnostics and a trimmed copy of the rejected response part. */
function schemaFailure(
  origin: string,
  operation: 'search' | 'discovery' | 'details',
  started: number,
  fields: string[],
  value: unknown,
) {
  return new ApiException(
    502,
    ApiErrorCode.InvalidResponse,
    'Kinopoisk returned an invalid catalog response',
    true,
    undefined,
    undefined,
    {
      provider: 'kinopoisk',
      origin: new URL(origin).origin,
      operation,
      stage: 'schema',
      elapsedMs: Math.round(performance.now() - started),
      validationFields: fields,
      responseExcerpt: responseExcerpt(value, fields),
    },
  );
}

/** Converts a provider genre name into its provider-scoped key. The resolver maps it to an internal key. */
function genreKey(name: string): string {
  return `provider:kinopoisk:${name.trim().toLocaleLowerCase('ru')}`;
}

/** Converts a numeric provider score into attributed catalog metadata. */
function providerRating(value: number | null | undefined, source: string, retrievedAt: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 10) return [];

  return [{ value, scale: 10, provenance: { source, retrievedAt, verified: true } }];
}

/**
 * Returns a safe HTTPS poster link, or null. Kinopoisk also gives TMDB images in other sizes. Such
 * a link gets the size that the poster service accepts.
 */
function posterUrlOf(url: unknown): string | null {
  if (typeof url !== 'string' || !URL.canParse(url) || new URL(url).protocol !== 'https:')
    return null;

  return isTmdbImageUrl(url) ? normalizeTmdbImageUrl(url) : url;
}

/** Normalizes one classified provider movie without guessing title language or season totals. */
function normalizeMovie(
  movie: KinopoiskMovieDto,
  category: Category.Films | Category.Tv,
  retrievedAt: string,
) {
  const source = `https://www.kinopoisk.ru/${CATALOG_PATHS[category]}/${movie.id}/`;
  // The main name comes first. A name without a known language uses the script of its text.
  const titles = titlesFrom([
    { text: movie.name ?? '', language: 'und' },
    ...(movie.names ?? []).map(({ name, language }) => ({
      text: name ?? '',
      language: TITLE_LANGUAGES[language?.toUpperCase() ?? ''] ?? 'und',
    })),
    { text: movie.alternativeName ?? '', language: 'und' },
  ]);
  const granularity = GRANULARITIES[category];
  const references: ProviderReference[] = [{ source: 'kinopoisk', id: String(movie.id) }];

  if (/^tt\d+$/.test(movie.externalId?.imdb ?? ''))
    references.push({ source: 'imdb', id: movie.externalId!.imdb! });

  // TMDB uses the same numbers for movies and TV shows, so the ID keeps the kind.
  if (Number.isSafeInteger(movie.externalId?.tmdb) && movie.externalId!.tmdb! > 0)
    references.push({ source: 'tmdb', id: `${TMDB_KINDS[category]}/${movie.externalId!.tmdb}` });

  const poster = posterUrlOf(movie.poster?.url);
  const snapshot: Snapshot = {
    titles,
    descriptions: descriptionsFrom([{ text: movie.description ?? '' }]),
    descriptionSources: null,
    posterUrl: poster,
    posterUrlRu: russianPosterUrl(poster),
    year:
      typeof movie.year === 'number' && Number.isSafeInteger(movie.year) && movie.year > 0
        ? movie.year
        : null,
    genres: [
      ...new Set(
        (movie.genres ?? []).flatMap(({ name }) => (name?.trim() ? [genreKey(name)] : [])),
      ),
    ],
    format: FORMATS[movie.type] ?? Format.Unknown,
    episodeCount: null,
    availableEpisodeCount: null,
    providerRatings: [
      ...providerRating(movie.rating?.kp, source, retrievedAt),
      ...(references.some((reference) => reference.source === 'imdb')
        ? providerRating(
            movie.rating?.imdb,
            `https://www.imdb.com/title/${movie.externalId!.imdb}/`,
            retrievedAt,
          )
        : []),
      ...(references.some((reference) => reference.source === 'tmdb')
        ? providerRating(
            movie.rating?.tmdb,
            `https://www.themoviedb.org/${TMDB_KINDS[category]}/${movie.externalId!.tmdb}`,
            retrievedAt,
          )
        : []),
    ],
    references,
  };

  // The main name, other names and `alternativeName` that are not in the title map.
  const alternativeTitles = alternativeTitlesFrom(
    [movie.name, ...(movie.names ?? []).map(({ name }) => name), movie.alternativeName],
    titles,
  );

  return { category, granularity, snapshot, alternativeTitles };
}

/** Implements versioned Kinopoisk search, cursor discovery and detail endpoints. */
export class KinopoiskDevAdapter implements CatalogSearchAdapter {
  readonly schemaVersion = 7;
  readonly capability: CatalogProviderCapability = {
    provider: 'kinopoisk',
    categories: [Category.Films, Category.Tv],
    operations: ['search', 'details', 'resolve-reference'],
    browse: true,
    searchFilters: [],
    searchOrdering: [],
    filters: ['year', 'format', 'providerRating'],
    ordering: Object.keys(ORDERING),
    referenceSources: ['kinopoisk', 'imdb', 'tmdb'],
    languages: [Locale.En, Locale.Ru],
  };

  constructor(
    private readonly origin: string,
    private readonly apiKey: string,
    private readonly identity: CatalogIdentityService,
    private readonly fetcher: typeof fetch = fetch,
    private readonly budget?: Pick<KinopoiskDayBudget, 'countRequest' | 'markExhausted'>,
  ) {}

  /** Searches text or performs documented structured discovery with category enforcement. */
  async search(
    request: CatalogSearchRequest & { provider: string },
  ): Promise<CatalogSearchResponse> {
    const category = request.category as Category.Films | Category.Tv;
    const types = TYPES[category];
    const filters = request.filters ?? {};

    if (request.query.trim() && (Object.keys(filters).length || request.order !== undefined))
      throw new ApiException(
        400,
        ApiErrorCode.ValidationError,
        'Kinopoisk cannot combine text search and structured filters',
      );

    if (
      !types ||
      Object.keys(filters).some((key) => !this.capability.filters.includes(key)) ||
      (request.order !== undefined && !Object.hasOwn(ORDERING, request.order))
    )
      throw new ApiException(400, ApiErrorCode.ValidationError, 'Kinopoisk request is unsupported');

    const upstreamPageSize = request.order
      ? Math.min(KINOPOISK_UPSTREAM_PAGE_SIZE, request.pageSize + 1)
      : KINOPOISK_UPSTREAM_PAGE_SIZE;
    const parameters = new URLSearchParams({
      limit: String(upstreamPageSize),
    });
    let path: string;

    if (request.query.trim()) {
      path = '/v1.4/movie/search';
      parameters.set('query', request.query.trim());
    } else {
      path = request.order ? '/v1.5/movie' : '/v1.4/movie';
      parameters.append('type', types[0]);
      parameters.append('type', types[1]);
      parameters.append('selectFields', 'id');
      parameters.append('selectFields', 'type');
      parameters.append('selectFields', 'isSeries');
      parameters.append('selectFields', 'name');
      parameters.append('selectFields', 'alternativeName');
      parameters.append('selectFields', 'description');
      parameters.append('selectFields', 'year');
      parameters.append('selectFields', 'poster');
      parameters.append('selectFields', 'rating');
      parameters.append('selectFields', 'externalId');
      parameters.append('selectFields', 'names');
      parameters.append('selectFields', 'genres');

      if (filters.year !== undefined) parameters.set('year', String(filters.year));

      if (filters.format !== undefined) parameters.set('type', String(filters.format));

      if (filters.providerRating !== undefined)
        parameters.set('rating.kp', String(filters.providerRating));

      if (request.order !== undefined) {
        const [field, direction] = ORDERING[request.order];
        parameters.append('sortField', field);
        parameters.append('sortType', direction);
      }
    }

    const seen = new Set<number>();
    const records: CatalogRecord[] = [];
    let pending: KinopoiskMovieDto[] = [];
    // Only stored records count, so a record with a conflict takes no place on a page.
    let accepted = 0;
    let replacementPages = 0;
    const start = (request.page - 1) * request.pageSize;
    const end = start + request.pageSize;
    let exhausted = false;

    const cursors = new Set<string>();

    for (let page = 1; page <= KINOPOISK_MAX_SCAN_PAGES; page += 1) {
      let docs: KinopoiskMovieDto[];

      if (request.order) {
        const envelope = this.validateCursorEnvelope(await this.request(`${path}?${parameters}`));

        if (
          envelope.limit !== upstreamPageSize ||
          envelope.docs.length > upstreamPageSize ||
          (envelope.hasNext &&
            (!envelope.next || !envelope.docs.length || cursors.has(envelope.next)))
        )
          throw new ApiException(
            502,
            ApiErrorCode.InvalidResponse,
            'Kinopoisk returned inconsistent cursor pagination',
            true,
          );

        docs = envelope.docs;
        exhausted = !envelope.hasNext;

        if (envelope.hasNext && envelope.next) {
          cursors.add(envelope.next);
          parameters.set('next', envelope.next);
        }
      } else {
        parameters.set('page', String(page));
        const envelope = this.validateEnvelope(
          await this.request(`${path}?${parameters}`),
          request.query.trim() ? 'search' : 'discovery',
        );

        if (
          envelope.page !== page ||
          envelope.limit !== upstreamPageSize ||
          envelope.docs.length > upstreamPageSize
        )
          throw new ApiException(
            502,
            ApiErrorCode.InvalidResponse,
            'Kinopoisk returned inconsistent pagination',
            true,
          );

        docs = envelope.docs;
        exhausted =
          envelope.docs.length === 0 ||
          (envelope.total !== undefined
            ? page * upstreamPageSize >= envelope.total
            : envelope.docs.length < upstreamPageSize);
      }

      for (const movie of docs) {
        if (!this.matchesCategory(movie, category) || seen.has(movie.id)) continue;

        seen.add(movie.id);
        pending.push(movie);
      }

      // Nothing is stored before the scan has enough candidates.
      if (seen.size <= end && !exhausted && page < KINOPOISK_MAX_SCAN_PAGES) continue;

      const stored = await this.storeCandidates(pending, category, accepted, start, end);
      records.push(...stored.records);
      accepted = stored.accepted;
      pending = [];

      if (accepted > end || exhausted || replacementPages === KINOPOISK_MAX_REPLACEMENT_PAGES)
        break;

      replacementPages += 1;
    }

    const hasMore = accepted > end;

    return {
      schemaVersion: 1,
      locale: request.locale,
      page: request.page,
      results: records,
      hasMore,
      ...(!hasMore && !exhausted ? { limitation: 'lookahead-exhausted' as const } : {}),
    };
  }

  /**
   * Stores the candidates in their order until the page and the record after it are accepted.
   * Returns the records of the display page and the new number of accepted records.
   */
  private async storeCandidates(
    candidates: KinopoiskMovieDto[],
    category: Category.Films | Category.Tv,
    acceptedBefore: number,
    start: number,
    end: number,
  ): Promise<{ records: CatalogRecord[]; accepted: number }> {
    // The Kinopoisk reference selects the item, so a stored record of this kind has no conflict.
    // Outside the display page, it needs no write.
    const known = await this.identity.storedIds(
      'kinopoisk',
      candidates.map(({ id }) => String(id)),
      { category, granularity: GRANULARITIES[category] },
    );
    const records: CatalogRecord[] = [];
    let accepted = acceptedBefore;

    for (const movie of candidates) {
      if (accepted > end) break;

      const inPage = accepted >= start && accepted < end;

      if (!inPage && known.has(String(movie.id))) {
        accepted += 1;
        continue;
      }

      try {
        const record = await this.store(normalizeMovie(movie, category, new Date().toISOString()));
        accepted += 1;

        if (inPage) records.push(record);
      } catch (error) {
        // `store` reports the conflict. The other results stay usable.
        if (!isIdentityConflict(error)) throw error;
      }
    }

    return { records, accepted };
  }

  /** Resolves exact KinoPoisk, IMDb or TMDB references without converting HD IDs. */
  async resolveReference(source: string, id: string): Promise<CatalogRecord> {
    let movie: KinopoiskMovieDto;
    const tmdb = TMDB_ID.exec(id);

    if (source === 'kinopoisk' && /^\d+$/.test(id)) {
      movie = await this.readMovie(id);
    } else if (source === 'imdb' && /^tt\d+$/.test(id)) {
      movie = await this.resolveExternal('externalId.imdb', id);
    } else if (source === 'tmdb' && tmdb) {
      movie = await this.resolveExternal('externalId.tmdb', tmdb[2]!);
    } else {
      throw new ApiException(
        400,
        ApiErrorCode.ValidationError,
        'Provider reference is unsupported',
      );
    }

    const category = this.classify(movie);

    if (!category || (source === 'tmdb' && tmdb?.[1] !== TMDB_KINDS[category]))
      throw new ApiException(404, ApiErrorCode.NotFound, 'Provider catalog record was not found');

    const normalized = normalizeMovie(movie, category, new Date().toISOString());

    const record = await this.store(normalized);

    // The Kinopoisk item is refreshed, but the requested ID names another catalog item.
    if (!record.snapshot.references.some((known) => known.source === source && known.id === id))
      throw new ApiException(409, ApiErrorCode.Conflict, 'Catalog references conflict');

    return record;
  }

  /**
   * Stores a record through the identity service. The Kinopoisk reference selects the item. An
   * IMDb or TMDB reference that another item owns is left out and reported, as a conflict is.
   */
  private async store({
    category,
    granularity,
    snapshot,
    alternativeTitles,
  }: ReturnType<typeof normalizeMovie>): Promise<CatalogRecord> {
    const id = snapshot.references[0]!.id;

    try {
      const record = await this.identity.observe(
        category,
        granularity,
        snapshot,
        alternativeTitles,
        { primarySource: 'kinopoisk', keepNames: true },
      );
      const stored = new Set(record.snapshot.references.map(referenceKey));
      const foreign = snapshot.references.filter(
        (reference) => !stored.has(referenceKey(reference)),
      );

      if (foreign.length)
        reportRecordFailure(
          'kinopoisk',
          id,
          'catalog-reference-conflict',
          new ApiException(
            409,
            ApiErrorCode.Conflict,
            `Another catalog item has the reference ${foreign.map((item) => `${item.source}:${item.id}`).join(', ')}`,
          ),
        );

      return record;
    } catch (error) {
      if (isIdentityConflict(error))
        reportRecordFailure('kinopoisk', id, 'catalog-identity-conflict', error);

      throw error;
    }
  }

  /** Reads one provider detail and persists its stable verified identity. */
  async details(id: string): Promise<CatalogRecord> {
    return this.resolveReference('kinopoisk', id);
  }

  /** Resolves a single external identifier and rejects absent or ambiguous matches. */
  private async resolveExternal(field: string, id: string): Promise<KinopoiskMovieDto> {
    const parameters = new URLSearchParams({ page: '1', limit: '2', [field]: id });
    for (const fieldName of ['id', 'type', 'name', 'alternativeName', 'externalId'])
      parameters.append('selectFields', fieldName);
    const envelope = this.validateEnvelope(
      await this.request(`/v1.4/movie?${parameters}`),
      'discovery',
    );
    const matches = envelope.docs.filter((movie) =>
      field.endsWith('.imdb')
        ? movie.externalId?.imdb === id
        : String(movie.externalId?.tmdb) === id,
    );

    if (matches.length !== 1)
      throw new ApiException(
        matches.length ? 409 : 404,
        matches.length ? ApiErrorCode.Conflict : ApiErrorCode.NotFound,
        'Provider reference could not be resolved exactly',
      );

    const movie = await this.readMovie(String(matches[0].id));
    const returnedId = field.endsWith('.imdb')
      ? movie.externalId?.imdb
      : String(movie.externalId?.tmdb);

    if (returnedId !== id)
      throw new ApiException(
        502,
        ApiErrorCode.InvalidResponse,
        'Kinopoisk returned a mismatched reference',
        true,
      );

    return movie;
  }

  /** Rejects detail identity changes before attaching references or persisting metadata. */
  private async readMovie(id: string): Promise<KinopoiskMovieDto> {
    const movie = this.validateMovie(await this.request(`/v1.4/movie/${id}`));

    if (String(movie.id) !== id)
      throw new ApiException(
        502,
        ApiErrorCode.InvalidResponse,
        'Kinopoisk returned a mismatched title ID',
        true,
      );

    return movie;
  }

  /** Checks provider type and series indicator before applying the product category. */
  private classify(movie: KinopoiskMovieDto): Category.Films | Category.Tv | null {
    if (TYPES[Category.Films].includes(movie.type)) {
      if (movie.isSeries === true) return null;

      return Category.Films;
    }

    if (TYPES[Category.Tv].includes(movie.type)) {
      if (movie.isSeries === false) return null;

      return Category.Tv;
    }

    return null;
  }

  /** Confirms that a text-search result belongs to the requested category. */
  private matchesCategory(
    movie: KinopoiskMovieDto,
    category: Category.Films | Category.Tv,
  ): boolean {
    return this.classify(movie) === category;
  }

  /** Validates the response envelope and records safe field diagnostics on failure. */
  private validateEnvelope(value: unknown, operation: 'search' | 'discovery') {
    const started = performance.now();

    if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw schemaFailure(this.origin, operation, started, ['response'], value);

    const result = plainToInstance(KinopoiskMoviesResponseDto, value);
    const errors = validateSync(result, {
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });

    if (errors.length)
      throw schemaFailure(this.origin, operation, started, validationFields(errors), value);

    return result;
  }

  /** Validates the ordered discovery cursor envelope and its normalized movie fields. */
  private validateCursorEnvelope(value: unknown) {
    const started = performance.now();

    if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw schemaFailure(this.origin, 'discovery', started, ['response'], value);

    const result = plainToInstance(KinopoiskCursorResponseDto, value);
    const errors = validateSync(result, {
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });

    if (errors.length)
      throw schemaFailure(this.origin, 'discovery', started, validationFields(errors), value);

    return result;
  }

  /** Validates one detail response and records safe field diagnostics on failure. */
  private validateMovie(value: unknown) {
    const started = performance.now();

    if (typeof value !== 'object' || value === null || Array.isArray(value))
      throw schemaFailure(this.origin, 'details', started, ['response'], value);

    const result = plainToInstance(KinopoiskMovieDto, value);
    const errors = validateSync(result, {
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
    });

    if (errors.length)
      throw schemaFailure(this.origin, 'details', started, validationFields(errors), value);

    return result;
  }

  /** Sends authenticated requests and preserves safe operational failure diagnostics. */
  private request(path: string): Promise<unknown> {
    return measureRequestPart('kinopoisk', () => this.fetchJson(path));
  }

  /** Updates the shared day budget. A failure does not stop a search or detail request. */
  private async account(update: () => Promise<void> | undefined): Promise<void> {
    try {
      await update();
    } catch (error) {
      Sentry.captureException(error);
    }
  }

  private async fetchJson(path: string): Promise<unknown> {
    const started = performance.now();
    const url = new URL(path, this.origin);
    let operation: 'search' | 'details' | 'discovery' = 'discovery';

    if (url.pathname.endsWith('/search')) operation = 'search';

    if (/\/movie\/\d+$/.test(url.pathname)) operation = 'details';

    const failure = (
      status: number,
      code: ApiErrorCode,
      message: string,
      stage: 'transport' | 'http' | 'body' | 'json',
      upstreamStatus?: number,
      networkCode?: string,
    ) =>
      new ApiException(
        status,
        code,
        message,
        status >= 500 || status === 429,
        undefined,
        undefined,
        {
          provider: 'kinopoisk',
          origin: url.origin,
          operation,
          stage,
          elapsedMs: Math.round(performance.now() - started),
          upstreamStatus,
          networkCode,
        },
      );
    let response: Response;

    await this.account(() => this.budget?.countRequest());

    try {
      response = await fetchKinopoisk(this.fetcher, url, this.apiKey, AbortSignal.timeout(30_000));
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      const code =
        typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : undefined;
      const networkCode =
        typeof code === 'string' &&
        /^(?:E[A-Z_]+|UND_ERR_[A-Z_]+|CERT_[A-Z_]+|DEPTH_ZERO_SELF_SIGNED_CERT)$/.test(code)
          ? code
          : 'UNKNOWN';

      if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name))
        throw failure(
          504,
          ApiErrorCode.TransportError,
          'Kinopoisk request timed out',
          'transport',
          undefined,
          'TIMEOUT',
        );

      throw failure(
        503,
        ApiErrorCode.ProviderUnavailable,
        'Kinopoisk API connection failed',
        'transport',
        undefined,
        networkCode,
      );
    }

    if (!response.ok) {
      if (response.status === 403) {
        const reason = await readLimitedBody(response, 10_000).catch(() => null);

        if (reason && isDayLimitBody(reason.toString('utf8')))
          await this.account(() => this.budget?.markExhausted());
      } else await response.body?.cancel();

      if (response.status === 404)
        throw failure(
          404,
          ApiErrorCode.NotFound,
          'Provider catalog record was not found',
          'http',
          response.status,
        );

      if (response.status === 401)
        throw failure(
          503,
          ApiErrorCode.ProviderUnavailable,
          'Kinopoisk credentials were rejected',
          'http',
          response.status,
        );

      if (response.status === 403)
        throw failure(
          503,
          ApiErrorCode.ProviderUnavailable,
          'Kinopoisk access or quota was denied',
          'http',
          response.status,
        );

      if (response.status === 429)
        throw failure(
          429,
          ApiErrorCode.RateLimited,
          'Kinopoisk API rate limit was reached',
          'http',
          response.status,
        );

      throw failure(
        503,
        ApiErrorCode.ProviderUnavailable,
        'Kinopoisk API returned an unsuccessful response',
        'http',
        response.status,
      );
    }

    let body: string;

    try {
      body = await response.text();
    } catch {
      throw failure(
        503,
        ApiErrorCode.TransportError,
        'Kinopoisk response body could not be read',
        'body',
        response.status,
      );
    }

    if (Buffer.byteLength(body, 'utf8') > 1_000_000)
      throw failure(
        502,
        ApiErrorCode.InvalidResponse,
        'Kinopoisk response exceeded its size limit',
        'body',
        response.status,
      );

    try {
      return JSON.parse(body);
    } catch {
      throw failure(
        502,
        ApiErrorCode.InvalidResponse,
        'Kinopoisk response was not valid JSON',
        'json',
        response.status,
      );
    }
  }
}
