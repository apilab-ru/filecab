import { describe, expect, it } from 'vitest';
import { allowedCatalogOptions, orderForField, providerRequest } from './catalog-order';
import { Category, Locale, type CatalogProviderCapability } from '@filecab/contracts';

const orders = ['id', 'year-asc', 'year-desc', 'rating-desc'];

describe('catalog order', () => {
  it('keeps the current direction when the new field supports it', () => {
    expect(orderForField(orders, 'year', 'rating-desc')).toBe('year-desc');
  });

  it('selects the first supported direction when the current one is not supported', () => {
    expect(orderForField(orders, 'rating', 'year-asc')).toBe('rating-desc');
    expect(orderForField(orders, 'id', 'year-desc')).toBe('id');
  });

  it('uses the provider default order when no field is selected', () => {
    expect(orderForField(orders, '', 'year-desc')).toBe('');
  });

  it('uses search capabilities only for a text query', () => {
    const capability = {
      filters: ['year', 'format'],
      ordering: orders,
      searchFilters: ['year'],
      searchOrdering: [],
    } as unknown as CatalogProviderCapability;

    expect(allowedCatalogOptions(capability, '  ')).toEqual({
      filters: ['year', 'format'],
      orders,
    });
    expect(allowedCatalogOptions(capability, 'title')).toEqual({ filters: ['year'], orders: [] });
  });
});

describe('year filter', () => {
  const request = {
    category: Category.Films,
    query: '',
    locale: Locale.En,
    page: 1,
    pageSize: 12,
    filters: { year: 2020, format: 'movie' },
    order: 'year-desc',
  };

  it('sends one year as a range to a provider without a year filter or orders', () => {
    const local = {
      filters: ['yearFrom', 'yearTo', 'format'],
      ordering: [],
    } as unknown as CatalogProviderCapability;

    expect(allowedCatalogOptions(local, '').filters).toContain('year');
    expect(providerRequest(request, local)).toEqual({
      ...request,
      filters: { yearFrom: 2020, yearTo: 2020, format: 'movie' },
      order: undefined,
    });
  });

  it('keeps the year and the order for a provider that advertises them', () => {
    const provider = {
      filters: ['year', 'format'],
      ordering: ['year-desc'],
    } as unknown as CatalogProviderCapability;

    expect(providerRequest(request, provider)).toEqual(request);
  });
});
