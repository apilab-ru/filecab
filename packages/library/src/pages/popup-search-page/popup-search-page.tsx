import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Category, type CatalogSearchRequest, type Locale } from '@filecab/contracts';
import { Button } from '@filecab/ui';
import { CatalogMessages } from '../../components/catalog-messages/catalog-messages';
import { CategoryTabs } from '../../components/category-tabs/category-tabs';
import { PopupCard } from '../../components/popup-card/popup-card';
import { useCatalogSearch } from '../../hooks/use-catalog-search';
import { useInterfacePreferences } from '../../hooks/use-interface-preferences';
import { useOnline } from '../../hooks/use-online';
import { usePopupQuery } from '../../hooks/use-popup-query';
import { useWorkspace } from '../../hooks/use-workspace';
import { POPUP_PAGE_SIZE } from './model-popup-search-page';
import './popup-search-page.scss';
import { PopupSkeleton } from '../../components/popup-skeleton/popup-skeleton';

/** Searches the catalog by category and title in the popup. A click on a result opens the editor. */
export function PopupSearchPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { category } = useParams();
  const { origin } = useWorkspace();
  const { locale } = useInterfacePreferences();
  const online = useOnline();
  const [query, setQuery] = usePopupQuery();
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const valid = Object.values(Category).includes(category as Category);
  const request: CatalogSearchRequest = {
    category: valid ? (category as Category) : Category.Anime,
    query,
    locale: locale as Locale,
    page,
    pageSize: POPUP_PAGE_SIZE,
  };
  const search = useCatalogSearch(origin, request, retry);
  const queryKey = JSON.stringify([request.category, query.trim(), locale]);
  const results = search.result?.results ?? [];

  // A new category, title or locale starts again from the first page.
  useEffect(() => setPage(1), [queryKey]);

  if (!valid) return <Navigate replace to="/search/anime" />;

  return (
    <section className="popup-search" aria-label={t('search')}>
      <CategoryTabs
        value={request.category}
        onChange={(value) => navigate({ pathname: `/search/${value}`, search: location.search })}
      />
      <input
        className="popup-search__input"
        type="search"
        aria-label={t('popupSearchQuery')}
        placeholder={t('popupSearchQuery')}
        value={query}
        maxLength={200}
        onChange={(event) => setQuery(event.target.value)}
      />
      <CatalogMessages
        search={search}
        online={online}
        onRetry={() => setRetry((value) => value + 1)}
      />
      {search.loading && online && <PopupSkeleton label={t('catalogLoading')} />}
      {results.length > 0 && (
        <ul className="popup-search__results" aria-label={t('popupSearchResults')}>
          {results.map((record) => (
            <PopupCard key={record.catalogId} record={record} />
          ))}
        </ul>
      )}
      {(page > 1 || search.result?.hasMore) && (
        <nav className="popup-search__pages" aria-label={t('popupSearchResults')}>
          <Button
            disabled={search.loading || page === 1}
            onClick={() => setPage((value) => value - 1)}
          >
            {t('previousPage')}
          </Button>
          <span className="popup-search__page">{t('catalogPageNumber', { page })}</span>
          <Button
            disabled={search.loading || !search.result?.hasMore}
            onClick={() => setPage((value) => value + 1)}
          >
            {t('nextPage')}
          </Button>
        </nav>
      )}
    </section>
  );
}
