import { SortDirection } from '@filecab/contracts';
import type { CatalogProviderCapability, CatalogSearchRequest } from '@filecab/contracts';

const DIRECTION_SUFFIX = /-(asc|desc)$/;

/** Splits a provider order value such as `year-desc` into its field and direction. */
export function parseOrder(value: string) {
  const direction = DIRECTION_SUFFIX.exec(value)?.[1] as SortDirection | undefined;

  return { field: value.replace(DIRECTION_SUFFIX, ''), direction };
}

/** Returns the filters and orders that the provider takes for a browse or a text search. */
function providerOptions(capability: CatalogProviderCapability, query: string) {
  if (!query.trim()) return { filters: capability.filters, orders: capability.ordering };

  return {
    filters: capability.searchFilters ?? capability.filters,
    orders: capability.searchOrdering ?? capability.ordering,
  };
}

/** True when the provider takes a year range in place of one year. */
function takesYearRange(filters: string[]) {
  return !filters.includes('year') && filters.includes('yearFrom') && filters.includes('yearTo');
}

/** Returns the filter controls of the advertised filters. A year range shows as one year. */
export function catalogFilterKeys(filters: string[]) {
  return takesYearRange(filters) ? [...filters, 'year'] : filters;
}

/** Returns the filters and orders that the provider supports for a browse or a text search. */
export function allowedCatalogOptions(
  capability: CatalogProviderCapability | undefined,
  query: string,
) {
  if (!capability) return { filters: [], orders: [] };

  const { filters, orders } = providerOptions(capability, query);

  return { filters: catalogFilterKeys(filters), orders };
}

/**
 * Adapts a request to the provider before it is sent: a provider with a year range gets the
 * selected year as both bounds, and an order that the provider does not have is left out.
 */
export function providerRequest(
  request: CatalogSearchRequest,
  capability: CatalogProviderCapability,
): CatalogSearchRequest {
  const { filters: supported, orders } = providerOptions(capability, request.query);
  const { year, ...rest } = request.filters ?? {};
  const range = year !== undefined && takesYearRange(supported);

  return {
    ...request,
    filters: range ? { ...rest, yearFrom: year, yearTo: year } : request.filters,
    order: request.order && orders.includes(request.order) ? request.order : undefined,
  };
}

/** Lists the distinct sort fields of the supported orders in their advertised sequence. */
export function orderFields(orders: string[]) {
  return [...new Set(orders.map((value) => parseOrder(value).field))];
}

/** Lists the supported order values with an explicit direction for one field. */
export function fieldDirections(orders: string[], field: string) {
  return orders.filter((value) => {
    const parsed = parseOrder(value);

    return parsed.direction && parsed.field === field;
  });
}

/** Selects the order for a new field, keeping the current direction when the field supports it. */
export function orderForField(orders: string[], field: string, current?: string) {
  if (!field) return '';

  const direction = (current && parseOrder(current).direction) || SortDirection.Asc;
  const preferred = `${field}-${direction}`;

  return (
    orders.find((value) => value === preferred) ??
    orders.find((value) => parseOrder(value).field === field) ??
    ''
  );
}
