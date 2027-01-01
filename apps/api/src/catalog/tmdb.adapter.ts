import {
  ApiErrorCode,
  CatalogImportOutcome,
  Category,
  Locale,
  type CatalogProviderCapability,
  type CatalogRecord,
  type CatalogSearchRequest,
  type CatalogSearchResponse,
  type ProviderReference,
} from '@filecab/contracts';
import * as Sentry from '@sentry/nestjs';
import { ApiException } from '../http/api-error';
import type { CatalogIdentityService } from './catalog-identity.service';
import { isIdentityConflict, reportRecordFailure } from './catalog-record-report';
import type { CatalogSearchAdapter } from './catalog-search.service';
import type { ParallelLimit } from './parallel-limit';
import { itemFailure } from './provider-pause';
import { isTmdbRecordMissing, type TmdbClient } from './tmdb.client';
import type { TmdbDetailDto, TmdbRowDto } from './tmdb.dto';
import {
  TMDB_ANIME_KEYWORD,
  TMDB_KINDS,
  TMDB_PROVIDER,
  TmdbKind,
  TmdbRejectionReason,
  type TmdbChangesPage,
  type TmdbChangesQuery,
  type TmdbDiscoverPage,
  type TmdbDiscoverQuery,
  type TmdbDiscoverRow,
  type TmdbStoredTitle,
  type TmdbTitleResult,
  type TmdbVotesQuery,
} from './tmdb.models';
import {
  TmdbRejectionError,
  hasKinopoiskData,
  isRejectedRow,
  mergeTmdbSnapshot,
  normalizeTmdbDetail,
  tmdbReferenceId,
  validTmdbDate,
  yearOfTmdbDate,
} from './tmdb.normalization';

const REFERENCE_ID = /^(movie|tv)\/([1-9]\d*)$/;

/** An IMDb title ID. The pattern makes it safe to put in a request path. */
const IMDB_ID = /^tt\d{7,10}$/;

/** A text search reads at most this many upstream pages of 20 rows. */
const MAX_SEARCH_PAGES = 10;

/**
 * A text search reads at most this many details above its page size. They are for rejected
 * records, for records of earlier pages that are not stored and for the record after the page.
 */
const EXTRA_SEARCH_READS = 40;

const YEAR_PARAMETERS: Readonly<Record<TmdbKind, string>> = {
  [TmdbKind.Movie]: 'primary_release_year',
  [TmdbKind.Tv]: 'first_air_date_year',
};

const DATE_PARAMETERS: Readonly<Record<TmdbKind, string>> = {
  [TmdbKind.Movie]: 'primary_release_date',
  [TmdbKind.Tv]: 'first_air_date',
};

/** Settings of the adapter besides the connection. */
export interface TmdbAdapterOptions {
  imageOrigin: string;
  /** Parallel detail requests of one text search. */
  concurrency: number;
  /**
   * Gives a changed snapshot to the linked library entries and returns their number. An entry
   * with the current snapshot does not change.
   */
  publishEntries: (catalogId: string) => Promise<number>;
}

/** Identifies one TMDB record. */
interface TmdbReference {
  kind: TmdbKind;
  id: number;
}

/** Reads the kind and the number of a reference ID, for example `movie/603`. */
function parseReferenceId(value: string): TmdbReference {
  const [, kind, digits] = REFERENCE_ID.exec(value) ?? [];
  const id = Number(digits);

  if (!kind || !Number.isSafeInteger(id))
    throw new ApiException(400, ApiErrorCode.ValidationError, 'Provider reference ID is invalid');

  return { kind: kind as TmdbKind, id };
}

/** Builds the date filter of a discover query: the year, or one month of it. */
function discoverPeriod({ kind, year, month }: TmdbDiscoverQuery): Record<string, string> {
  if (month === undefined) return { [YEAR_PARAMETERS[kind]]: String(year) };

  const prefix = `${year}-${String(month).padStart(2, '0')}`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();

  return {
    [`${DATE_PARAMETERS[kind]}.gte`]: `${prefix}-01`,
    [`${DATE_PARAMETERS[kind]}.lte`]: `${prefix}-${lastDay}`,
  };
}

/** Converts a discover row. `year` is the year of a row without a valid date. */
function discoverRow(kind: TmdbKind, row: TmdbRowDto, year: number): TmdbDiscoverRow {
  const date = kind === TmdbKind.Movie ? row.release_date : row.first_air_date;

  return {
    id: tmdbReferenceId(kind, row.id),
    popularity: row.popularity ?? 0,
    year: yearOfTmdbDate(date) ?? year,
    tmdbVotes: row.vote_count ?? null,
    releaseDate: validTmdbDate(date),
  };
}

/**
 * Supplies films and series from TMDB: text search, details and the typed operations of the
 * catalog import and update jobs. A detail response is the only source of stored data.
 */
export class TmdbAdapter implements CatalogSearchAdapter {
  readonly schemaVersion = 1;
  readonly capability: CatalogProviderCapability = {
    provider: TMDB_PROVIDER,
    categories: [Category.Films, Category.Tv],
    operations: ['search', 'details', 'resolve-reference'],
    browse: false,
    filters: [],
    ordering: [],
    referenceSources: [TMDB_PROVIDER, 'imdb'],
    languages: [Locale.En, Locale.Ru],
  };

  constructor(
    private readonly client: TmdbClient,
    private readonly identity: CatalogIdentityService,
    private readonly options: TmdbAdapterOptions,
  ) {}

  /** Searches titles by text. It reads the detail of each result and stores it. */
  async search(
    request: CatalogSearchRequest & { provider: string },
  ): Promise<CatalogSearchResponse> {
    const kind = TMDB_KINDS[request.category];
    const query = request.query.trim();

    if (!kind || !query || Object.keys(request.filters ?? {}).length || request.order !== undefined)
      throw new ApiException(400, ApiErrorCode.ValidationError, 'TMDB request is unsupported');

    const { records, hasMore, limited } = await this.searchRecords(
      kind,
      query,
      (request.page - 1) * request.pageSize,
      request.pageSize,
    );

    return {
      schemaVersion: 1,
      locale: request.locale,
      page: request.page,
      results: records,
      hasMore,
      ...(limited ? { limitation: 'lookahead-exhausted' as const } : {}),
    };
  }

  /** Reads and stores a record by its TMDB ID, for example `movie/603`, or its IMDb ID. */
  async resolveReference(source: string, id: string): Promise<CatalogRecord> {
    if (source === 'imdb') return this.resolveImdbId(id);

    if (source !== TMDB_PROVIDER)
      throw new ApiException(
        400,
        ApiErrorCode.ValidationError,
        'Provider reference is unsupported',
      );

    return this.details(id);
  }

  /** Finds the only film or series of an IMDb ID, then reads and stores it. */
  private async resolveImdbId(imdbId: string): Promise<CatalogRecord> {
    if (!IMDB_ID.test(imdbId))
      throw new ApiException(400, ApiErrorCode.ValidationError, 'Provider reference ID is invalid');

    const found = await this.client.findByImdbId(imdbId);
    const references: TmdbReference[] = [
      ...found.movie_results.map(({ id }) => ({ kind: TmdbKind.Movie, id })),
      ...found.tv_results.map(({ id }) => ({ kind: TmdbKind.Tv, id })),
    ];
    const [reference] = references;

    if (!reference)
      throw new ApiException(404, ApiErrorCode.NotFound, 'Provider catalog record was not found');

    if (references.length > 1)
      throw new ApiException(409, ApiErrorCode.Conflict, 'Provider reference resolves ambiguously');

    const detail = await this.client.detail(reference.kind, reference.id);

    if (detail.external_ids.imdb_id?.trim() !== imdbId)
      throw new ApiException(
        502,
        ApiErrorCode.InvalidResponse,
        'TMDB returned a mismatched reference',
        true,
      );

    const { record, foreignReferences } = await this.store(reference.kind, detail);

    // The TMDB item is refreshed, but the requested ID names another catalog item.
    if (foreignReferences.some(({ source, id }) => source === 'imdb' && id === imdbId))
      throw new ApiException(409, ApiErrorCode.Conflict, 'Catalog references conflict');

    return record;
  }

  /** Reads and stores a record by its reference ID. A skipped record is an error. */
  async details(id: string): Promise<CatalogRecord> {
    const reference = parseReferenceId(id);

    return (
      await this.store(reference.kind, await this.client.detail(reference.kind, reference.id))
    ).record;
  }

  /**
   * Reads and stores one title for a job, and publishes the linked library entries. `writeLimit`
   * bounds the parallel database writes. Anime, identity conflicts and missing records are outcomes. Conflicts are already reported to Sentry. Other failures throw `ApiException`: use
   * `providerPause` and `itemFailure`. An adult record throws `TmdbRejectionError`.
   */
  async readTitle(
    id: string,
    writeLimit: ParallelLimit = (write) => write(),
  ): Promise<TmdbTitleResult> {
    const reference = parseReferenceId(id);

    try {
      const detail = await this.client.detail(reference.kind, reference.id);

      return await writeLimit(() => this.store(reference.kind, detail));
    } catch (error) {
      if (isTmdbRecordMissing(error)) return { outcome: CatalogImportOutcome.UpstreamMissing };

      if (error instanceof TmdbRejectionError && error.reason === TmdbRejectionReason.Anime)
        return { outcome: CatalogImportOutcome.SkippedAnime };

      if (isIdentityConflict(error)) return { outcome: CatalogImportOutcome.Conflicts };

      throw error;
    }
  }

  /**
   * Reads one discover page of a year or a month. When `totalPages` of a year is more than
   * `TMDB_MAX_DISCOVER_PAGES`, read each month of that year.
   */
  async discoverPage(query: TmdbDiscoverQuery): Promise<TmdbDiscoverPage> {
    const response = await this.client.discover(query.kind, {
      ...discoverPeriod(query),
      sort_by: 'popularity.desc',
      include_adult: 'false',
      without_keywords: String(TMDB_ANIME_KEYWORD),
      page: String(query.page),
    });

    return {
      page: response.page,
      totalPages: response.total_pages,
      rows: response.results.map((row) => discoverRow(query.kind, row, query.year)),
    };
  }

  /** Reads one discover page of titles with at least `minVotes` votes, most votes first. */
  async votesPage(query: TmdbVotesQuery): Promise<TmdbDiscoverPage> {
    const { kind, from, to, minVotes, originalLanguage, page } = query;
    const response = await this.client.discover(kind, {
      ...(from ? { [`${DATE_PARAMETERS[kind]}.gte`]: from } : {}),
      [`${DATE_PARAMETERS[kind]}.lte`]: to,
      'vote_count.gte': String(minVotes),
      ...(originalLanguage ? { with_original_language: originalLanguage } : {}),
      sort_by: 'vote_count.desc',
      include_adult: 'false',
      without_keywords: String(TMDB_ANIME_KEYWORD),
      page: String(page),
    });
    const year = Number(to.slice(0, 4));

    return {
      page: response.page,
      totalPages: response.total_pages,
      rows: response.results.map((row) => discoverRow(kind, row, year)),
    };
  }

  /** Reads one page of the records that changed between two dates. */
  async changesPage(query: TmdbChangesQuery): Promise<TmdbChangesPage> {
    const response = await this.client.changes(query.kind, {
      start_date: query.startDate,
      end_date: query.endDate,
      page: String(query.page),
    });

    return {
      page: response.page,
      totalPages: response.total_pages,
      ids: response.results.map(({ id }) => tmdbReferenceId(query.kind, id)),
    };
  }

  /**
   * Collects one display page of accepted records. Only accepted records count, for the earlier
   * pages, for this page and for the record after it, so no result is lost and `hasMore` is true
   * only for a deliverable record. `limited` tells that a bound ended the search.
   */
  private async searchRecords(
    kind: TmdbKind,
    query: string,
    start: number,
    pageSize: number,
  ): Promise<{ records: CatalogRecord[]; hasMore: boolean; limited: boolean }> {
    const end = start + pageSize;
    const seen = new Set<number>();
    const records: CatalogRecord[] = [];
    /** The accepted items. Two TMDB records can belong to one item, which counts one time. */
    const accepted = new Set<string>();
    let readsLeft = pageSize + EXTRA_SEARCH_READS;

    for (let page = 1; page <= MAX_SEARCH_PAGES; page += 1) {
      const { ids, last } = await this.searchPage(kind, query, page, seen);
      // Outside the display page, a record that TMDB already supplied needs no read.
      const fetched = await this.identity.fetchedIds(
        TMDB_PROVIDER,
        ids.map((id) => tmdbReferenceId(kind, id)),
      );

      while (ids.length) {
        if (readsLeft === 0) return { records, hasMore: false, limited: true };

        const inPage = accepted.size >= start && accepted.size < end;
        // The batch never passes the next border, so all its records are on the same side of it.
        const border = accepted.size < start ? start : Math.max(end, accepted.size + 1);
        const batch = ids.splice(0, Math.min(border - accepted.size, readsLeft));
        const isKnown = (id: number) => !inPage && fetched.has(tmdbReferenceId(kind, id));
        const unread = batch.filter((id) => !isKnown(id));
        const stored = await this.storeResults(kind, unread);
        readsLeft -= unread.length;

        for (const id of batch) {
          const catalogId = isKnown(id) && fetched.get(tmdbReferenceId(kind, id));

          if (catalogId) accepted.add(catalogId);
        }

        for (const record of stored) {
          if (inPage && !accepted.has(record.catalogId)) records.push(record);

          accepted.add(record.catalogId);
        }

        if (accepted.size > end) return { records, hasMore: true, limited: false };
      }

      if (last) return { records, hasMore: false, limited: false };
    }

    return { records, hasMore: false, limited: true };
  }

  /**
   * Reads the new IDs of one upstream search page. Adult rows, anime rows and titles
   * with the anime mark are left out.
   */
  private async searchPage(
    kind: TmdbKind,
    query: string,
    page: number,
    seen: Set<number>,
  ): Promise<{ ids: number[]; last: boolean }> {
    const response = await this.client.search(kind, {
      query,
      include_adult: 'false',
      page: String(page),
    });
    const ids: number[] = [];

    for (const row of response.results) {
      if (seen.has(row.id) || isRejectedRow(row)) continue;

      seen.add(row.id);
      ids.push(row.id);
    }

    const marked = await this.identity.animeIds(
      TMDB_PROVIDER,
      ids.map((id) => tmdbReferenceId(kind, id)),
    );

    return {
      ids: ids.filter((id) => !marked.has(tmdbReferenceId(kind, id))),
      last: page >= response.total_pages,
    };
  }

  /** Stores the search results in their order. A record that cannot be stored is left out. */
  private async storeResults(kind: TmdbKind, ids: number[]): Promise<CatalogRecord[]> {
    const details = await this.searchDetails(kind, ids);
    const records: CatalogRecord[] = [];

    for (const id of ids) {
      const detail = details.get(id);

      if (!detail) continue;

      try {
        records.push((await this.store(kind, detail)).record);
      } catch (error) {
        if (!(error instanceof TmdbRejectionError) && !isIdentityConflict(error)) throw error;
      }
    }

    return records;
  }

  /** Reads the details of search results in parallel. A failure of one record skips only it. */
  private async searchDetails(kind: TmdbKind, ids: number[]): Promise<Map<number, TmdbDetailDto>> {
    const queue = [...ids];
    const details = new Map<number, TmdbDetailDto>();
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        try {
          details.set(id, await this.client.detail(kind, id));
        } catch (error) {
          if (!itemFailure(error)) {
            // The whole search fails, so the other workers stop.
            queue.length = 0;
            throw error;
          }

          if (!isTmdbRecordMissing(error))
            reportRecordFailure(
              TMDB_PROVIDER,
              tmdbReferenceId(kind, id),
              'catalog-search-item-failed',
              error,
            );
        }
      }
    };

    await Promise.all(Array.from({ length: this.options.concurrency }, worker));

    return details;
  }

  /**
   * Publishes a stored snapshot to the linked library entries. A failure does not fail the read:
   * the record is stored, and the next read publishes the entries that still differ.
   */
  private async publish(catalogId: string): Promise<number> {
    try {
      return await this.options.publishEntries(catalogId);
    } catch (error) {
      Sentry.captureException(error, { tags: { provider: TMDB_PROVIDER } });

      return 0;
    }
  }

  /**
   * Stores a detail through the identity service. The TMDB reference selects the item. An IMDb
   * reference that another item owns is left out and reported, as an identity conflict is.
   */
  private async store(kind: TmdbKind, detail: TmdbDetailDto): Promise<TmdbStoredTitle> {
    const fetchedAt = new Date();
    const { category, granularity, snapshot, alternativeTitles, popularity, features } =
      normalizeTmdbDetail(kind, detail, this.options.imageOrigin, fetchedAt);
    let outcome: TmdbStoredTitle['outcome'] = CatalogImportOutcome.Created;
    let foreignReferences: ProviderReference[] = [];

    try {
      const record = await this.identity.observe(
        category,
        granularity,
        snapshot,
        alternativeTitles,
        {
          primarySource: TMDB_PROVIDER,
          keepNames: true,
          merge: (stored, incoming, catalogId, context) => {
            outcome = CatalogImportOutcome.Created;
            foreignReferences = context.foreignReferences;

            if (stored)
              outcome =
                hasKinopoiskData(stored) && !context.fetchedAt
                  ? CatalogImportOutcome.MatchedKinopoisk
                  : CatalogImportOutcome.Refreshed;

            return mergeTmdbSnapshot(stored, incoming, catalogId, context);
          },
          popularity: popularity ?? undefined,
          features,
          fetchedAt,
        },
      );

      if (foreignReferences.length)
        reportRecordFailure(
          TMDB_PROVIDER,
          tmdbReferenceId(kind, detail.id),
          'catalog-reference-conflict',
          new ApiException(
            409,
            ApiErrorCode.Conflict,
            `Another catalog item has the reference ${foreignReferences.map(({ source, id }) => `${source}:${id}`).join(', ')}`,
          ),
        );

      return {
        outcome,
        record,
        popularity,
        fetchedAt,
        // A new item has no linked entries.
        entries:
          outcome === CatalogImportOutcome.Created ? 0 : await this.publish(record.catalogId),
        foreignReferences,
      };
    } catch (error) {
      if (isIdentityConflict(error))
        reportRecordFailure(
          TMDB_PROVIDER,
          tmdbReferenceId(kind, detail.id),
          'catalog-identity-conflict',
          error,
        );

      throw error;
    }
  }
}
