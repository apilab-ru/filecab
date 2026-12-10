import './public-libraries.scss';

import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PublicLibrarySort } from '@filecab/contracts';
import { PUBLIC_LIBRARY_SETTINGS_ANCHOR, useMobileLayout, useTranslation } from '@filecab/library';
import { Button, Icon, IconName, Select } from '@filecab/ui';
import { SETTINGS_PATH } from '../../../home/models/home-links';
import { usePublicLibraries } from '../../use-public-libraries';
import { PublicLibraryCard } from '../public-library-card/public-library-card';
import { PublicLibraryCardSkeleton } from '../public-library-card-skeleton/public-library-card-skeleton';
import { SEARCH_MAX_LENGTH, SKELETON_COUNT, SORT_LABELS } from './model-public-libraries';

const SORTS = Object.values(PublicLibrarySort);

/** Lists the public libraries with a username search and an order. The URL keeps both. */
export function PublicLibraries() {
  const { t } = useTranslation();
  const mobile = useMobileLayout();
  const navigate = useNavigate();
  const [parameters, setParameters] = useSearchParams();
  const query = (parameters.get('q') ?? '').slice(0, SEARCH_MAX_LENGTH);
  const sort = SORTS.find((value) => value === parameters.get('sort')) ?? PublicLibrarySort.Updated;
  const list = usePublicLibraries(query, sort);
  // A library can move to a later page between two requests. Show it only once.
  const libraries = useMemo(
    () => [
      ...new Map(
        list.data?.pages.flatMap((page) =>
          page.libraries.map((library) => [library.username, library] as const),
        ),
      ).values(),
    ],
    [list.data],
  );

  /** Writes one URL parameter. An empty value removes it. */
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(parameters);

    if (value) next.set(key, value);
    else next.delete(key);

    setParameters(next, { replace: true });
  };

  return (
    <section className="public-libraries" aria-label={t('publicLibrariesTitle')}>
      <header className="public-libraries__header">
        <div className="public-libraries__intro">
          {/* The mobile layout shows the title in its header. */}
          {!mobile && <h1 className="public-libraries__title">{t('publicLibrariesTitle')}</h1>}
          <p className="public-libraries__lead">{t('publicLibrariesLead')}</p>
        </div>
        <Button
          className="public-libraries__share"
          onClick={() => navigate(`${SETTINGS_PATH}#${PUBLIC_LIBRARY_SETTINGS_ANCHOR}`)}
        >
          <Icon name={IconName.Share} />
          {t('publicLibrariesShare')}
        </Button>
      </header>
      <div className="public-libraries__toolbar">
        <label className="public-libraries__search">
          <Icon name={IconName.Search} />
          <input
            className="public-libraries__search-input"
            type="search"
            aria-label={t('publicLibrariesSearch')}
            placeholder={t('publicLibrariesSearch')}
            maxLength={SEARCH_MAX_LENGTH}
            value={query}
            onChange={(event) => update('q', event.target.value)}
          />
        </label>
        <div className="public-libraries__sort">
          <span className="public-libraries__sort-label" aria-hidden="true">
            {t('publicLibrariesSort')}
          </span>
          <Select
            className="public-libraries__sort-select"
            aria-label={t('publicLibrariesSort')}
            dropdown
            value={sort}
            options={SORTS.map((value) => ({ value, label: t(SORT_LABELS[value]) }))}
            onValueChange={(value) =>
              update('sort', value === PublicLibrarySort.Updated ? '' : value)
            }
          />
        </div>
      </div>
      {list.isPending && (
        <div role="status" aria-label={t('publicLibrariesLoading')}>
          <div className="public-libraries__list" aria-hidden="true">
            {Array.from({ length: SKELETON_COUNT }, (_, index) => (
              <PublicLibraryCardSkeleton key={index} />
            ))}
          </div>
        </div>
      )}
      {list.isError && !list.data && (
        <div className="public-libraries__message" role="alert">
          <h2 className="public-libraries__message-title">{t('loadErrorTitle')}</h2>
          <p className="public-libraries__message-text">{t('loadErrorText')}</p>
          <Button className="fc-button--primary" onClick={() => void list.refetch()}>
            <Icon name={IconName.Refresh} />
            {t('refresh')}
          </Button>
        </div>
      )}
      {list.data && libraries.length === 0 && (
        <p className="public-libraries__message" role="status">
          {t(query.trim() ? 'publicLibrariesNoMatches' : 'publicLibrariesEmpty')}
        </p>
      )}
      {libraries.length > 0 && (
        <ul className="public-libraries__list" aria-busy={list.isPlaceholderData}>
          {libraries.map((library) => (
            <PublicLibraryCard key={library.username} library={library} />
          ))}
        </ul>
      )}
      {list.isFetchNextPageError && (
        <p className="public-libraries__more-error" role="alert">
          {t('publicLibrariesMoreFailed')}
        </p>
      )}
      {list.hasNextPage && (
        <Button
          className="public-libraries__more"
          disabled={list.isFetchingNextPage || list.isPlaceholderData}
          onClick={() => void list.fetchNextPage()}
        >
          {t('publicLibrariesMore')}
        </Button>
      )}
    </section>
  );
}
