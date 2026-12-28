import { Category, isKinopoiskImageUrl } from '@filecab/contracts';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validateSync } from 'class-validator';
import { fetchKinopoisk } from '../catalog/kinopoisk-fetch';
import { readLimitedBody } from '../http/read-limited-body';
import { isDayLimitBody, type KinopoiskTokenStatus } from '../catalog/kinopoisk-day-budget';
import {
  KinopoiskPosterDto,
  KinopoiskPosterResponseDto,
  KinopoiskPosterVotesDto,
  KinopoiskTokenDto,
} from './worker-kinopoisk.dto';

/** The largest number of TMDB IDs in one lookup. */
export const LOOKUP_BATCH = 250;

/** The largest TMDB number that a lookup accepts. */
const MAX_TMDB_ID = 2_147_483_647;

const TIMEOUT_MS = 30_000;

const MAX_RESPONSE_BYTES = 1_048_576;

/** The Kinopoisk types of each category. */
const TYPES: Readonly<Record<Category.Films | Category.Tv, readonly string[]>> = {
  [Category.Films]: ['movie', 'cartoon'],
  [Category.Tv]: ['tv-series', 'animated-series'],
};

/** The Kinopoisk type of anime films and anime series. */
const ANIME_TYPE = 'anime';

const SELECT_FIELDS = ['id', 'externalId', 'poster', 'type', 'isSeries', 'votes'];

/** The result of one lookup. */
export interface PosterLookup {
  /** The poster links by TMDB ID. */
  links: Map<number, string>;
  /** The TMDB IDs that Kinopoisk lists as anime. */
  animeIds: Set<number>;
  /** The `votes.kp` counts by TMDB ID, only for results with a count above 0. */
  votes: Map<number, number>;
  /** The TMDB IDs with a result of the category, so their vote count is read. */
  matched: Set<number>;
  /** The cursor of the next page of results, or null after the last page. */
  next: string | null;
}

/** A failed Kinopoisk request. `dayLimit` marks the 403 day-limit response. */
export class KinopoiskLookupError extends Error {
  constructor(
    message: string,
    readonly dayLimit = false,
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * Builds the query of a lookup. It throws before a request that Kinopoisk would reject.
 * `postersOnly` leaves out the records without a poster, so a vote read turns it off. `next` is the
 * cursor of a later page.
 */
export function posterQuery(
  category: Category.Films | Category.Tv,
  ids: number[],
  postersOnly = true,
  next?: string,
): string {
  const types = TYPES[category];

  if (
    !types ||
    !ids.length ||
    ids.length > LOOKUP_BATCH ||
    ids.some((id) => !Number.isSafeInteger(id) || id < 1 || id > MAX_TMDB_ID)
  )
    throw new KinopoiskLookupError('Invalid poster lookup');

  const parameters = new URLSearchParams({ limit: String(LOOKUP_BATCH) });

  for (const type of [...types, ANIME_TYPE]) parameters.append('type', type);

  for (const id of ids) parameters.append('externalId.tmdb', String(id));

  for (const field of SELECT_FIELDS) parameters.append('selectFields', field);

  if (postersOnly) parameters.append('notNullFields', 'poster.url');

  if (next) parameters.append('next', next);

  return `/v1.5/movie?${parameters}`;
}

/** Tells whether a link is an HTTPS poster link on a Kinopoisk host, without credentials. */
function isPosterLink(link: string): boolean {
  if (!URL.canParse(link)) return false;

  const url = new URL(link);

  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.hash &&
    isKinopoiskImageUrl(link)
  );
}

/** Returns the valid instance of a response value, or null. */
function validated<T extends object>(type: ClassConstructor<T>, value: unknown): T | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;

  const result = plainToInstance(type, value);

  return validateSync(result, { forbidUnknownValues: true }).length ? null : result;
}

/** Sends the Kinopoisk requests of the poster worker. */
export class KinopoiskPosterClient {
  constructor(
    private readonly origin: string,
    private readonly apiKey: string,
    private readonly request: typeof fetch = fetch,
  ) {}

  /** Reads the day budget. This request does not use the day limit. */
  async token(signal: AbortSignal): Promise<KinopoiskTokenStatus> {
    const result = validated(KinopoiskTokenDto, await this.get('/v1.5/token', signal));

    if (!result) throw new KinopoiskLookupError('Invalid token response');

    return result;
  }

  /**
   * Looks up the posters of TMDB IDs of one category. It returns only results whose ID is in
   * the batch and whose type matches. A link also needs a poster on a Kinopoisk host; a vote count
   * does not. An anime result gives no link and no vote count. Films and series have separate TMDB numbers, so it counts only for its own kind.
   * It reads one page of results; `next` of the result is the cursor of the next page.
   */
  async posters(
    category: Category.Films | Category.Tv,
    ids: number[],
    signal: AbortSignal,
    postersOnly = true,
    next?: string,
  ): Promise<PosterLookup> {
    const response = validated(
      KinopoiskPosterResponseDto,
      await this.get(posterQuery(category, ids, postersOnly, next), signal),
    );

    if (!response || (response.hasNext && (!response.next || response.next === next)))
      throw new KinopoiskLookupError('Invalid poster response');

    const wanted = new Set(ids);
    const links = new Map<number, string>();
    const animeIds = new Set<number>();
    const matched = new Set<number>();
    const votes = new Map<number, number>();

    for (const value of response.docs) {
      const movie = validated(KinopoiskPosterDto, value);

      if (!movie || !wanted.has(movie.externalId.tmdb)) continue;

      const { tmdb } = movie.externalId;
      const link = movie.poster?.url;

      if (
        movie.poster &&
        movie.type === ANIME_TYPE &&
        movie.isSeries === (category === Category.Tv)
      )
        animeIds.add(tmdb);

      if (!TYPES[category].includes(movie.type)) continue;

      matched.add(tmdb);
      const count = validated(KinopoiskPosterVotesDto, movie.votes);

      // A count of 0 is no count. Two results with one TMDB ID give the higher count.
      if (count && count.kp > (votes.get(tmdb) ?? 0)) votes.set(tmdb, count.kp);

      if (link && isPosterLink(link) && !links.has(tmdb)) links.set(tmdb, link);
    }

    // Two results with one TMDB ID disagree, so they do not prove that the title is anime.
    return {
      links,
      animeIds: new Set([...animeIds].filter((id) => !matched.has(id))),
      votes,
      matched,
      next: response.hasNext ? response.next! : null,
    };
  }

  /** Sends one authenticated request and reads its JSON body. */
  private async get(path: string, signal: AbortSignal): Promise<unknown> {
    let response: Response;
    let body: Buffer | null;

    try {
      response = await fetchKinopoisk(
        this.request,
        new URL(path, this.origin),
        this.apiKey,
        AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      );
      body = await readLimitedBody(response, MAX_RESPONSE_BYTES);
    } catch {
      // The error can hold the address, so it is not kept.
      throw new KinopoiskLookupError('Kinopoisk request failed');
    }

    if (!response.ok)
      throw new KinopoiskLookupError(
        'Kinopoisk refused a request',
        response.status === 403 && isDayLimitBody(body?.toString('utf8') ?? ''),
        response.status,
      );

    try {
      return JSON.parse(body!.toString('utf8'));
    } catch {
      throw new KinopoiskLookupError('Invalid Kinopoisk response');
    }
  }
}
