import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IconName } from '@filecab/ui';
import type { Category, CatalogRecord } from '@filecab/contracts';
import { CatalogSkeleton } from '../../components/catalog-skeleton/catalog-skeleton';
import { BrowserFilters } from '../../components/browser-filters/browser-filters';
import type { BrowserFilter } from '../../components/browser-filters/model-browser-filters';
import { CatalogFilterPanel } from '../../components/catalog-filter-panel/catalog-filter-panel';
import { CatalogResults } from '../../components/catalog-results/catalog-results';
import type { TitleColumn } from '../../components/title-results/model-title-results';
import { CatalogMessages } from '../../components/catalog-messages/catalog-messages';
import { CatalogPagination } from '../../components/catalog-pagination/catalog-pagination';
import { FiltersButton } from '../../components/filters-button/filters-button';
import { LoadMore } from '../../components/load-more/load-more';
import { ResultsRegion } from '../../components/results-region/results-region';
import { ResultsNotice } from '../../components/results-notice/results-notice';
import { ResultsNoticeTone } from '../../components/results-notice/model-results-notice';
import { ResultsSummary } from '../../components/results-summary/results-summary';
import { LibraryLayout } from '../../models/library-layout';
import { useWorkspace } from '../../hooks/use-workspace';
import { useCatalogSearch } from '../../hooks/use-catalog-search';
import { useCatalogOrderLabels } from '../../hooks/use-catalog-order-labels';
import { CATALOG_FILTER_FIELDS, useCatalogRoute } from '../../hooks/use-catalog-route';
import { usePageSizeOptions } from '../../hooks/use-page-sizes';
import { useMobileLayout } from '../../hooks/use-mobile-layout';
import { useOnline } from '../../hooks/use-online';
import { allowedCatalogOptions, parseOrder } from '../../domain/catalog-order';
import { SORT_DIRECTIONS, SortDirection } from '../../models/sort-direction';
import { CATALOG_COLUMNS, FORMATS, type CatalogPageProps } from './model-catalog-page';
import './catalog-page.scss';

/** Returns true when the provider supports a catalog filter and the category has its value. */
function supportedFilter(key: string, value: string, allowed: string[], category: Category) {
  if (!allowed.includes(key)) return false;

  if (key === 'year') return /^\d{1,4}$/.test(value) && Number(value) > 0;

  return FORMATS[category].includes(value);
}

/** Runs capability-aware catalog search while keeping the shared editor and owner library separate. */
export function CatalogPage({ category }: CatalogPageProps) {
  const { t } = useTranslation();
  const { origin } = useWorkspace();
  const mobile = useMobileLayout();
  const section = useRef<HTMLElement>(null);
  const pageSizes = usePageSizeOptions(section);
  const route = useCatalogRoute(category, pageSizes, mobile);
  const online = useOnline();
  const [retry, setRetry] = useState(0);
  const [panel, setPanel] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{
    scope: string;
    lastPage: number;
    records: CatalogRecord[];
  }>();
  const scope = JSON.stringify([origin, { ...route.request, page: 1 }]);
  const activePages = loaded?.scope === scope ? loaded : undefined;
  const needsFirstPage = mobile && route.page > (activePages?.lastPage ?? 0) + 1;
  const search = useCatalogSearch(origin, route.request, retry);
  const { fieldLabel } = useCatalogOrderLabels();
  const allowed = allowedCatalogOptions(search.capability, route.query);
  const total = search.result?.total;
  const lastPage = total === undefined ? undefined : Math.max(1, Math.ceil(total / route.pageSize));
  const layout = route.view === 'list' ? LibraryLayout.List : LibraryLayout.Grid;

  useEffect(() => {
    const response = search.result;

    if (!mobile || !response) return;

    setLoaded((current) => {
      if (response.page === 1) return { scope, lastPage: 1, records: response.results };

      if (current?.scope !== scope || response.page !== current.lastPage + 1) return current;

      const known = new Set(current.records.map((record) => record.catalogId));

      return {
        scope,
        lastPage: response.page,
        records: [
          ...current.records,
          ...response.results.filter((record) => !known.has(record.catalogId)),
        ],
      };
    });
  }, [mobile, scope, search.result]);

  useEffect(() => {
    // A later URL page needs the preceding pages before it can be shown on mobile.
    if (needsFirstPage) route.update('page', '1');
  }, [needsFirstPage, route.update]);

  // A filter can come from another screen. Remove it when the provider does not support it.
  const unsupported = search.capability
    ? CATALOG_FILTER_FIELDS.filter((key) => {
        const value = route.value(key);

        return value && !supportedFilter(key, value, allowed.filters, category);
      })
    : [];

  useEffect(() => {
    if (unsupported.length) route.apply(Object.fromEntries(unsupported.map((key) => [key, ''])));
  }, [unsupported.join()]);

  const filters = CATALOG_FILTER_FIELDS.filter((key) =>
    search.capability?.filters.includes(key),
  ).map((key): BrowserFilter => {
    const label = t(`catalogFilter_${key}`, { defaultValue: key });
    const options = [
      { value: '', label },
      ...FORMATS[category].map((value) => ({ value, label: value })),
    ];

    return {
      key,
      label,
      value: route.value(key),
      disabled: !allowed.filters.includes(key),
      onChange: (value) => route.update(key, value ?? ''),
      options: key === 'year' ? undefined : options,
    };
  });
  const active = filters.filter((filter) => filter.value);

  const columns = CATALOG_COLUMNS.map(({ key, label }): TitleColumn => ({
    key,
    label: t(label),
    directions: SORT_DIRECTIONS.filter((direction) =>
      allowed.orders.includes(`${key}-${direction}`),
    ),
    direction: SORT_DIRECTIONS.find((direction) => route.order === `${key}-${direction}`),
    onSort: (direction) => route.update('order', `${key}-${direction}`),
  }));
  const order = route.order ? parseOrder(route.order) : null;
  const records = activePages?.records ?? [];
  const retrySearch = () => setRetry((current) => current + 1);
  // A failure with no shown titles takes the place of the results. A failed next page stays inline.
  const loadFailed =
    online && (search.failed || search.capabilityError) && !records.length && !search.result;
  const messages = (
    <CatalogMessages search={search} online={online} onRetry={retrySearch} hideError={loadFailed} />
  );
  const failure = loadFailed && (
    <ResultsNotice
      role="alert"
      icon={IconName.Alert}
      tone={ResultsNoticeTone.Danger}
      title={t('loadErrorTitle')}
      text={t('loadErrorText')}
      action={{ icon: IconName.Refresh, label: t('refresh'), onClick: retrySearch }}
    />
  );
  const controls = (
    <>
      <BrowserFilters
        query={route.query}
        queryLabel={t('catalogQuery')}
        onQueryChange={(value) => route.update('q', value)}
        filters={[]}
        view={{
          list: route.view === 'list',
          onToggle: () => route.update('view', route.view === 'list' ? 'grid' : 'list'),
        }}
        actions={<FiltersButton active={active.length} onOpen={() => setPanel(true)} />}
      />
      {mobile && !loadFailed && (
        <ResultsSummary
          text={[
            total === undefined ? '' : t('titleTotal', { count: total }),
            active.map((filter) => filter.value).join(', '),
          ]
            .filter(Boolean)
            .join(' · ')}
          sort={
            order
              ? `${fieldLabel(order.field)} ${order.direction === SortDirection.Asc ? '↑' : '↓'}`
              : fieldLabel('')
          }
          onOpenFilters={() => setPanel(true)}
        />
      )}
    </>
  );

  return (
    <section ref={section} className="catalog-page" aria-label={t('catalog')}>
      {panel && (
        <CatalogFilterPanel
          open
          onOpenChange={setPanel}
          filters={filters}
          orders={allowed.orders}
          order={route.order}
          onApply={(values, nextOrder) => {
            route.apply({ ...values, order: nextOrder });
            setPanel(false);
            region.current?.scrollTo({ top: 0 });
          }}
        />
      )}
      {mobile ? (
        <ResultsRegion mobile controls={controls} regionRef={region}>
          {messages}
          {failure}
          {records.length > 0 && <CatalogResults records={records} view={route.view} mobile />}
          {search.loading && online && !records.length && <CatalogSkeleton layout={layout} />}
          {activePages?.lastPage === route.page && search.result?.hasMore && (
            <LoadMore
              layout={layout}
              onLoad={() => {
                if (!search.loading) route.update('page', String(route.page + 1));
              }}
            />
          )}
        </ResultsRegion>
      ) : (
        <>
          {controls}
          {messages}
          {search.result && (
            <CatalogResults records={search.result.results} view={route.view} columns={columns} />
          )}
          {search.loading && online && <CatalogSkeleton layout={layout} count={route.pageSize} />}
          {!search.result && (!search.loading || !online) && (
            <div className="title-results-region">{failure}</div>
          )}
        </>
      )}
      {!mobile && !loadFailed && (
        <CatalogPagination
          page={route.page}
          lastPage={lastPage}
          hasMore={Boolean(search.result?.hasMore)}
          loading={search.loading}
          hasResult={Boolean(search.result)}
          sortable={Boolean(search.capability?.ordering.length)}
          orders={allowed.orders}
          order={route.order}
          pageSize={route.pageSize}
          pageSizes={pageSizes}
          onOrderChange={(value) => route.update('order', value)}
          onPageSizeChange={route.setPageSize}
          onPageChange={(value) => route.update('page', String(value))}
        />
      )}
    </section>
  );
}
