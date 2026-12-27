import './genres-section.scss';

import { useState } from 'react';
import { CatalogProvider, Locale } from '@filecab/contracts';
import { Select } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { useAdminRefresh, useGenreReview, useGenres } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import { GenreConflictItem } from '../genre-conflict-item/genre-conflict-item';
import { GenreMappingItem } from '../genre-mapping-item/genre-mapping-item';
import { GenreRefresh } from '../genre-refresh/genre-refresh';
import { ALL_PROVIDERS } from '../history-section/model-history-section';
import { PublishEntries } from '../publish-entries/publish-entries';

/** Shows the genre review with its actions and the provider genre refresh. */
export function GenresSection() {
  const { t } = useTranslation();
  const [provider, setProvider] = useState<string>(ALL_PROVIDERS);
  const [stale, setStale] = useState(false);
  const review = useGenreReview(provider === ALL_PROVIDERS ? undefined : provider);
  const genres = useGenres();
  const refresh = useAdminRefresh();
  const list = genres.data?.genres ?? [];
  const changed = (entriesStale: boolean) => {
    if (entriesStale) setStale(true);

    refresh('genre-review', 'genres');
  };
  const empty = review.data && !review.data.conflicts.length && !review.data.mappings.length;

  return (
    <div className="genres-section">
      <div className="genres-section__refresh">
        {Object.values(CatalogProvider).flatMap((value) =>
          Object.values(Locale).map((locale) => (
            <GenreRefresh key={`${value}-${locale}`} provider={value} locale={locale} />
          )),
        )}
      </div>
      {stale && <PublishEntries />}
      <Select
        aria-label={t('catalogProvider')}
        className="genres-section__provider"
        value={provider}
        options={[
          { value: ALL_PROVIDERS, label: t('adminAllProviders') },
          ...Object.values(CatalogProvider).map((value) => ({
            value: String(value),
            label: value,
          })),
        ]}
        onValueChange={setProvider}
      />
      {review.isPending && <p className="genres-section__message">{t('adminLoading')}</p>}
      {review.isError && <AdminError error={review.error} onRetry={() => void review.refetch()} />}
      {genres.isError && <AdminError error={genres.error} onRetry={() => void genres.refetch()} />}
      {empty && <p className="genres-section__message">{t('adminNoReview')}</p>}
      <ul className="genres-section__list">
        {review.data?.conflicts.map((conflict) => (
          <GenreConflictItem
            key={conflict.conflictId}
            conflict={conflict}
            genres={list}
            onChanged={changed}
          />
        ))}
        {review.data?.mappings.map((mapping) => (
          <GenreMappingItem
            key={`${mapping.provider}-${mapping.externalId}`}
            mapping={mapping}
            genres={list}
            onChanged={changed}
          />
        ))}
      </ul>
    </div>
  );
}
