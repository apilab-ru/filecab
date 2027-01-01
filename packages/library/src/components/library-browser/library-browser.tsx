import { SORT_DIRECTIONS } from '@filecab/contracts';
import type { LibraryViewFilters } from '../../models/library-filters';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LibraryNoticeKind } from '../../models/library-notice';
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
import { LIBRARY_COLUMNS, type LibraryBrowserProps } from './model-library-browser';
import type { LibraryNotice } from '../../models/library-notice';

/** Gives no draft count, for a local library. Its browser counts the local matches. */
function useNoCount(): number | null {
  return null;
}

/**
 * Renders the active workspace library with shared add, edit and delete actions, or the
 * read-only server results of a remote source, such as a public library.
 */
export function LibraryBrowser({
  category,
  remote,
  notice: givenNotice,
  loading: givenLoading = false,
  searchLabel,
  loadingLabel,
  features,
  emptyState,
}: LibraryBrowserProps) {
  const { state, open, remove } = useWorkspace();
  const navigate = useNavigate();
  const mobile = useMobileLayout();
  const [panel, setPanel] = useState(false);
  const [draft, setDraft] = useState<LibraryViewFilters | null>(null);
  const region = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const { sizes: pageSizes, measured } = usePageSizeOptions(section);
  const readOnly = remote !== undefined;
  const available = !readOnly && Boolean(state.repository);
  const entries = readOnly ? [] : state.rows.map(({ entry }) => entry);
  const rowFor = (entryId: string) => state.rows.find(({ entry }) => entry.entryId === entryId);
  const {
    countFor,
    current,
    displayed,
    empty,
    filters,
    genres,
    hasMore,
    layout,
    loadMore,
    offered,
    order,
    pages,
    pageSize,
    query,
    results,
    setGenre,
    setOrder,
    setPage,
    setPageSize,
    setQuery,
    setSort,
    setView,
    sort,
    start,
    t,
    total,
  } = useLibraryBrowserDatasource({
    entries,
    category,
    mobile,
    // A notice or the loading skeletons replace the results, so the entries are not known.
    ready: !givenNotice && !givenLoading && (available || readOnly),
    pageSizes,
    pageSizeKnown: measured,
    remote,
    features,
  });
  // A browser keeps its source, so the same hook runs on each render.
  const useCount = remote?.useCount ?? useNoCount;
  const remoteCount = useCount({ category, query, filters: panel ? draft : null });
  let count = remoteCount;

  if (!remote) count = draft ? countFor(draft) : null;

  let notice: LibraryNotice | undefined = givenNotice;

  if (!notice && results?.failed)
    notice = { kind: LibraryNoticeKind.LoadFailed, onRetry: results.retry };

  const loading = givenLoading || Boolean(results?.loading);

  // A notice or the loading skeletons replace the results, the summary and the pagination.
  const replaced = Boolean(notice) || loading;
  /** Opens the filter panel. */
  const openPanel = () => {
    setPanel(true);
    features?.onFilterPanelOpen?.();
  };
  const controls = (
    <>
      <LibraryBrowserFilters
        query={query}
        queryLabel={searchLabel}
        activeFilters={activeFilterGroups(filters)}
        available={available || readOnly}
        onQueryChange={setQuery}
        onOpenFilters={openPanel}
      />
      {mobile && !replaced && (
        <LibrarySummary
          total={total}
          filters={filters}
          sort={sort}
          order={order}
          onOpenFilters={openPanel}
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
          count={count}
          offered={offered}
          onDraftChange={setDraft}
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
        {notice?.kind === LibraryNoticeKind.Locked && (
          <ResultsNotice
            role="status"
            icon={IconName.User}
            tone={ResultsNoticeTone.Accent}
            title={t('libraryLockedTitle')}
            text={t('libraryLockedText')}
            action={{
              icon: IconName.Settings,
              label: t('goToSettings'),
              onClick: () => navigate('/settings'),
            }}
            secondaryAction={
              notice.onExtensionSignIn && {
                icon: IconName.User,
                label: t('signInWithExtension'),
                onClick: notice.onExtensionSignIn,
              }
            }
          />
        )}
        {notice?.kind === LibraryNoticeKind.OtherAccount && (
          <ResultsNotice
            role="status"
            icon={IconName.Swap}
            tone={ResultsNoticeTone.Accent}
            title={t('libraryOtherAccountTitle')}
            text={t('libraryOtherAccountText')}
            action={{
              icon: IconName.Swap,
              label: t('syncSwitchLibrary'),
              onClick: notice.onSwitch,
            }}
          />
        )}
        {loading && !notice && (
          <div
            className={mobile ? 'library-browser__mobile-loading' : undefined}
            role="status"
            aria-label={loadingLabel ?? t('loadingLibrary')}
          >
            {mobile ? <MobileSkeleton /> : <CatalogSkeleton layout={layout} count={pageSize} />}
          </div>
        )}
        {!replaced &&
          (available || readOnly) &&
          displayed.length === 0 &&
          (empty && emptyState ? (
            emptyState
          ) : (
            <div className="library-browser__empty">
              <Icon name={IconName.Library} />
              <p>{empty ? t('emptyLibrary') : t('noMatches')}</p>
            </div>
          ))}
        {!replaced && mobile && (
          <MobileResults label={t('library')}>
            {displayed.map((entry) => {
              const row = available ? rowFor(entry.entryId) : undefined;

              return (
                <MobileEntry
                  key={entry.entryId}
                  entry={entry}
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
            columns={LIBRARY_COLUMNS.map((column) => {
              if (!('sort' in column)) return { key: column.key, label: t(column.label) };

              return {
                key: column.key,
                label: t(column.label),
                direction: sort === column.sort ? order : undefined,
                directions: SORT_DIRECTIONS,
                onSort: (direction) => setView({ filters, sort: column.sort, order: direction }),
              };
            })}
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
        {!replaced && mobile && hasMore && <LoadMore onLoad={loadMore} />}
      </ResultsRegion>
      {!mobile && !replaced && (
        <LibraryBrowserPagination
          pending={results?.pending}
          total={total}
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
