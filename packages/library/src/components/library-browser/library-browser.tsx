import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LibraryLayout } from '../../models/library-layout';
import { LibrarySort } from '../../models/library-sort';
import { LibraryNoticeKind } from '../../models/library-notice';
import { SORT_DIRECTIONS } from '../../models/sort-direction';
import { activeFilterGroups } from '../../domain/library-filters';
import { TitleResults } from '../title-results/title-results';
import './library-browser.scss';

import { Icon, IconName } from '@filecab/ui';
import { LibraryCard } from '../library-card/library-card';
import { MobileEntry } from '../mobile-entry/mobile-entry';
import { LibraryBrowserFilters } from '../library-browser-filters/library-browser-filters';
import { LibraryBrowserPagination } from '../library-browser-pagination/library-browser-pagination';
import { LibraryFilterPanel } from '../library-filter-panel/library-filter-panel';
import { LibrarySummary } from '../library-summary/library-summary';
import { LoadMore } from '../load-more/load-more';
import { MobileResults } from '../mobile-results/mobile-results';
import { MobileSkeleton } from '../mobile-skeleton/mobile-skeleton';
import { ResultsRegion } from '../results-region/results-region';
import { ResultsNotice } from '../results-notice/results-notice';
import { CatalogSkeleton } from '../catalog-skeleton/catalog-skeleton';
import { ResultsNoticeTone } from '../results-notice/model-results-notice';
import { useLibraryBrowserDatasource } from './library-browser-datasource';
import { useMobileLayout } from '../../hooks/use-mobile-layout';
import { useWorkspace } from '../../hooks/use-workspace';
import { usePageSizeOptions } from '../../hooks/use-page-sizes';
import type { LibraryBrowserProps } from './model-library-browser';

/**
 * Renders the active workspace library with shared add, edit and delete actions, or the given
 * read-only entries of a public library.
 */
export function LibraryBrowser({
  category,
  readOnlyEntries,
  notice,
  loading = false,
  searchLabel,
}: LibraryBrowserProps) {
  const { state, open, remove } = useWorkspace();
  const navigate = useNavigate();
  const mobile = useMobileLayout();
  const [panel, setPanel] = useState(false);
  const region = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const pageSizes = usePageSizeOptions(section);
  const readOnly = readOnlyEntries !== undefined;
  const available = !readOnly && Boolean(state.repository);
  const entries = readOnlyEntries ?? state.rows.map(({ entry }) => entry);
  const rowFor = (entryId: string) => state.rows.find(({ entry }) => entry.entryId === entryId);
  const {
    countFor,
    current,
    displayed,
    filters,
    genres,
    hasMore,
    layout,
    loadMore,
    matches,
    order,
    pages,
    pageSize,
    query,
    rows,
    setGenre,
    setLayout,
    setOrder,
    setPage,
    setPageSize,
    setQuery,
    setSort,
    setView,
    sort,
    start,
    t,
  } = useLibraryBrowserDatasource({
    entries,
    category,
    mobile,
    // A notice or the loading skeletons replace the results, so the entries are not known.
    ready: !notice && !loading && (available || readOnly),
    pageSizes,
  });

  // A notice or the loading skeletons replace the results, the summary and the pagination.
  const replaced = Boolean(notice) || loading;
  const controls = (
    <>
      <LibraryBrowserFilters
        query={query}
        queryLabel={searchLabel}
        activeFilters={activeFilterGroups(filters)}
        available={available || readOnly}
        onQueryChange={setQuery}
        onOpenFilters={() => setPanel(true)}
        list={layout === LibraryLayout.List}
        onToggleView={() =>
          setLayout(layout === LibraryLayout.List ? LibraryLayout.Grid : LibraryLayout.List)
        }
      />
      {mobile && !replaced && (
        <LibrarySummary
          total={matches.length}
          filters={filters}
          sort={sort}
          order={order}
          onOpenFilters={() => setPanel(true)}
        />
      )}
    </>
  );

  return (
    <section ref={section} className="library-browser" aria-label={t('library')}>
      {panel && (
        <LibraryFilterPanel
          open
          onOpenChange={setPanel}
          filters={filters}
          sort={sort}
          order={order}
          genres={genres}
          countFor={countFor}
          onApply={(nextFilters, nextSort, nextOrder) => {
            setView({ filters: nextFilters, sort: nextSort, order: nextOrder });
            setPanel(false);
            // New filters show their first matches.
            region.current?.scrollTo({ top: 0 });
          }}
        />
      )}
      <ResultsRegion mobile={mobile} controls={controls} regionRef={region}>
        {notice?.kind === LibraryNoticeKind.LoadFailed && (
          <ResultsNotice
            role="alert"
            icon={IconName.Alert}
            tone={ResultsNoticeTone.Danger}
            title={t('loadErrorTitle')}
            text={t('loadErrorText')}
            action={{ icon: IconName.Refresh, label: t('refresh'), onClick: notice.onRetry }}
          />
        )}
        {notice?.kind === LibraryNoticeKind.SignedOut && (
          <ResultsNotice
            role="status"
            icon={IconName.User}
            tone={ResultsNoticeTone.Accent}
            title={t('signedOutTitle')}
            text={t('signedOutText')}
            action={{
              icon: IconName.Settings,
              label: t('goToSettings'),
              onClick: () => navigate('/settings'),
            }}
          />
        )}
        {loading && !notice && (
          <div
            className={mobile ? 'library-browser__mobile-loading' : undefined}
            role="status"
            aria-label={t('loadingLibrary')}
          >
            {mobile ? (
              <MobileSkeleton layout={layout} />
            ) : (
              <CatalogSkeleton layout={layout} count={pageSize} />
            )}
          </div>
        )}
        {!replaced && (available || readOnly) && displayed.length === 0 && (
          <div className="library-browser__empty">
            <Icon name={IconName.Library} />
            <p>{rows.length ? t('noMatches') : t('emptyLibrary')}</p>
          </div>
        )}
        {!replaced && mobile && (
          <MobileResults layout={layout} label={t('library')}>
            {displayed.map((entry) => {
              const row = available ? rowFor(entry.entryId) : undefined;

              return (
                <MobileEntry
                  key={entry.entryId}
                  entry={entry}
                  layout={layout}
                  edit={row ? () => open(category, row) : undefined}
                  remove={row ? () => void remove(row) : undefined}
                  onGenre={setGenre}
                  readOnly={readOnly}
                />
              );
            })}
          </MobileResults>
        )}
        {!replaced && !mobile && (
          <TitleResults
            layout={layout}
            columns={[
              { key: LibrarySort.Title, label: t('Title') },
              { key: LibrarySort.Year, label: t('year') },
              { key: LibrarySort.Status, label: t('Status') },
              { key: LibrarySort.Episodes, label: t('episodes') },
              { key: LibrarySort.Rating, label: t('Rating') },
            ].map((column) => ({
              ...column,
              direction: sort === column.key ? order : undefined,
              directions: SORT_DIRECTIONS,
              onSort: (direction) => setView({ filters, sort: column.key, order: direction }),
            }))}
          >
            {displayed.map((entry) => {
              const row = available ? rowFor(entry.entryId) : undefined;

              return (
                <LibraryCard
                  key={entry.entryId}
                  entry={entry}
                  edit={row ? () => open(category, row) : undefined}
                  remove={row ? () => void remove(row) : undefined}
                  onGenre={setGenre}
                  readOnly={readOnly}
                />
              );
            })}
          </TitleResults>
        )}
        {!replaced && mobile && hasMore && <LoadMore layout={layout} onLoad={loadMore} />}
      </ResultsRegion>
      {!mobile && !replaced && (
        <LibraryBrowserPagination
          total={matches.length}
          start={start}
          current={current}
          pages={pages}
          pageSize={pageSize}
          pageSizes={pageSizes}
          sort={sort}
          order={order}
          onSortChange={setSort}
          onOrderChange={setOrder}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      )}
    </section>
  );
}
