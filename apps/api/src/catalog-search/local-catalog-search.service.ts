import {
  ApiErrorCode,
  type CatalogCapabilities,
  type CatalogProviderCapability,
  type CatalogSearchRequest,
  type CatalogSearchResponse,
  type LocalCatalogSearchFilters,
  type LocalCatalogSearchResponse,
} from '@filecab/contracts';
import { Inject, Injectable } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { CATALOG_DEFAULT_PROVIDERS, CatalogSearchService } from '../catalog/catalog-search.service';
import { DATABASE_CLIENT } from '../database/database.token';
import type { PrismaClient } from '../generated/prisma/client';
import { ApiException } from '../http/api-error';
import { findLocalCatalogItems } from './local-catalog-query';
import {
  LOCAL_CATALOG_CAPABILITY,
  LOCAL_CATALOG_DEFAULTS,
  LOCAL_CATALOG_PROVIDER,
  LOCAL_FILTER_CHECKS,
  LOCAL_ORDERS,
} from './model-local-catalog-search';

/** Rejects a filter or an order that local search does not advertise. */
function validateOptions({ filters = {}, order }: CatalogSearchRequest): void {
  const checks: Record<string, (value: unknown) => boolean> = LOCAL_FILTER_CHECKS;
  const valid = Object.entries(filters).every(
    ([filter, value]) => Object.hasOwn(checks, filter) && checks[filter]!(value),
  );

  if (!valid || (order !== undefined && !LOCAL_ORDERS.has(order)))
    throw new ApiException(
      400,
      ApiErrorCode.ValidationError,
      'Local catalog search does not support this request',
    );
}

/** Keeps the order of a fallback request only when the provider supports it. */
function providerOrder(
  { order, query }: CatalogSearchRequest,
  capability: CatalogProviderCapability,
): string | undefined {
  const supported = query.trim()
    ? (capability.searchOrdering ?? capability.ordering)
    : capability.ordering;

  return order !== undefined && supported.includes(order) ? order : undefined;
}

/**
 * Converts equal year bounds to the `year` filter for a provider that has only this filter. Other
 * filters stay unchanged, so the provider search rejects a range that it cannot apply.
 */
function providerFilters(
  { filters, query }: CatalogSearchRequest,
  capability: CatalogProviderCapability,
): CatalogSearchRequest['filters'] {
  const { yearFrom, yearTo, ...others } = filters ?? {};
  const supported = query.trim()
    ? (capability.searchFilters ?? capability.filters)
    : capability.filters;

  if (yearFrom === undefined || yearFrom !== yearTo || !supported.includes('year')) return filters;

  return { ...others, year: yearFrom };
}

/** Searches the local catalog database for GET /api/v1/catalog/search. */
@Injectable()
export class LocalCatalogSearchService {
  constructor(
    @Inject(DATABASE_CLIENT) private readonly database: PrismaClient,
    @Inject(CatalogSearchService) private readonly catalog: CatalogSearchService,
  ) {}

  /**
   * Reports the local search as the default of each category, together with the wired providers.
   * It is always available.
   */
  capabilities(): CatalogCapabilities {
    const { providers } = this.catalog.capabilities();

    return {
      schemaVersion: 1,
      defaults: LOCAL_CATALOG_DEFAULTS,
      providers: [LOCAL_CATALOG_CAPABILITY, ...providers],
    };
  }

  /** Searches the local catalog, or the provider that the request names. */
  async search(request: CatalogSearchRequest): Promise<CatalogSearchResponse> {
    if (request.provider !== undefined && request.provider !== LOCAL_CATALOG_PROVIDER)
      return this.catalog.search(request);

    validateOptions(request);

    const { total, items } = await findLocalCatalogItems(this.database, {
      category: request.category,
      query: request.query,
      locale: request.locale,
      filters: (request.filters ?? {}) as LocalCatalogSearchFilters,
      order: request.order === undefined ? undefined : LOCAL_ORDERS.get(request.order),
      offset: (request.page - 1) * request.pageSize,
      limit: request.pageSize,
    });
    const response: LocalCatalogSearchResponse = {
      schemaVersion: 1,
      locale: request.locale,
      page: request.page,
      results: items.slice(0, request.pageSize).map((item) => ({ schemaVersion: 1, ...item })),
      hasMore: items.length > request.pageSize,
      total,
    };

    if (total || request.page !== 1) return response;

    return this.searchFallback(request, response);
  }

  /**
   * Searches the default provider one time for a title that is not in the catalog yet. The
   * provider search stores its results. A disabled provider, or one that does not support the
   * request, keeps the empty result. An order that the provider does not have is left out. A provider failure also marks it as limited, because the
   * title can exist. See specs/catalog-spec.md#search-fallback.
   */
  private async searchFallback(
    request: CatalogSearchRequest,
    empty: LocalCatalogSearchResponse,
  ): Promise<CatalogSearchResponse> {
    const provider = CATALOG_DEFAULT_PROVIDERS[request.category];
    const capability = this.catalog
      .capabilities()
      .providers.find((candidate) => candidate.provider === provider);

    if (!capability) return empty;

    try {
      const found = await this.catalog.search({
        ...request,
        provider,
        filters: providerFilters(request, capability),
        order: providerOrder(request, capability),
      });

      if (!found.hasMore) return found;

      // The next page is a local search, so the provider pages after this one are not available.
      return { ...found, hasMore: false, total: undefined, limitation: 'lookahead-exhausted' };
    } catch (error) {
      if (!(error instanceof ApiException)) throw error;

      if (error.code === ApiErrorCode.ValidationError) return empty;

      // The response is successful, so the exception filter does not report this failure.
      if (error.httpStatus >= 500)
        Sentry.captureException(error, {
          tags: { provider, api_error_code: error.code },
          contexts: { provider_failure: { ...error.providerDiagnostic } },
        });

      return { ...empty, limitation: 'upstream-unavailable' };
    }
  }
}
