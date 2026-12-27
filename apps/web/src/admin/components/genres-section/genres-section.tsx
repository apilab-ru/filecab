import './genres-section.scss';

import { useState } from 'react';
import { Select } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { GENRE_PROVIDER_OPTIONS } from '../../models/genre-provider-options';
import { useAdminRefresh, useGenreReview, useGenres } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import { GenreConflictItem } from '../genre-conflict-item/genre-conflict-item';
import { GenreMappingItem } from '../genre-mapping-item/genre-mapping-item';
import { GenreRefresh } from '../genre-refresh/genre-refresh';
import { ALL_PROVIDERS } from '../history-section/model-history-section';
import { PublishEntries } from '../publish-entries/publish-entries';
import { GenreReviewStatus } from './model-genres-section';

/** Shows the genre review with its actions and the provider genre refresh. */
export function GenresSection() {
  const { t } = useTranslation();
  const [provider, setProvider] = useState<string>(ALL_PROVIDERS);
  const [status, setStatus] = useState(GenreReviewStatus.All);
  const [stale, setStale] = useState(false);
  const review = useGenreReview(provider === ALL_PROVIDERS ? undefined : provider);
  const genres = useGenres();
  const refresh = useAdminRefresh();
  const list = genres.data?.genres ?? [];
  const changed = (entriesStale: boolean) => {
    if (entriesStale) setStale(true);

    refresh('genre-review', 'genres');
  };
  const conflicts =
    status === GenreReviewStatus.All || status === GenreReviewStatus.Conflicts
      ? (review.data?.conflicts ?? [])
      : [];
  const mappings =
    review.data?.mappings.filter((mapping) => {
      if (status === GenreReviewStatus.All) return true;

      if (status === GenreReviewStatus.Conflicts) return false;

      return mapping.verified === (status === GenreReviewStatus.Verified);
    }) ?? [];
  const empty = review.data && !conflicts.length && !mappings.length;

  return (
    <div className="genres-section">
      <div className="genres-section__toolbar">
        <div className="genres-section__filters">
          <Select
            aria-label={t('catalogProvider')}
            value={provider}
            options={[
              { value: ALL_PROVIDERS, label: t('adminAllProviders') },
              ...GENRE_PROVIDER_OPTIONS,
            ]}
            onValueChange={setProvider}
          />
          <Select
            aria-label={t('Status')}
            value={status}
            options={[
              { value: GenreReviewStatus.All, label: t('adminAllStatuses') },
              { value: GenreReviewStatus.Unverified, label: t('adminUnverified') },
              { value: GenreReviewStatus.Verified, label: t('adminVerified') },
              { value: GenreReviewStatus.Conflicts, label: t('adminOpenConflicts') },
            ]}
            onValueChange={setStatus}
          />
        </div>
        <GenreRefresh />
      </div>
      {stale && <PublishEntries />}
      {review.isPending && <p className="genres-section__message">{t('adminLoading')}</p>}
      {review.isError && <AdminError error={review.error} onRetry={() => void review.refetch()} />}
      {genres.isError && <AdminError error={genres.error} onRetry={() => void genres.refetch()} />}
      {empty && <p className="genres-section__message">{t('adminNoReview')}</p>}
      {conflicts.length > 0 && (
        <ul className="genres-section__conflicts">
          {conflicts.map((conflict) => (
            <GenreConflictItem
              key={conflict.conflictId}
              conflict={conflict}
              genres={list}
              onChanged={changed}
            />
          ))}
        </ul>
      )}
      {mappings.length > 0 && (
        <table className="genres-section__table" aria-label={t('adminGenreMappings')}>
          <thead>
            <tr>
              <th className="genres-section__heading" scope="col">
                {t('catalogProvider')}
              </th>
              <th className="genres-section__heading" scope="col">
                {t('adminEnglish')}
              </th>
              <th className="genres-section__heading" scope="col">
                {t('adminRussian')}
              </th>
              <th className="genres-section__heading" scope="col">
                {t('adminMappedGenre')}
              </th>
              <th className="genres-section__heading" scope="col">
                {t('adminActions')}
              </th>
            </tr>
          </thead>
          <tbody>
            {mappings.map((mapping) => (
              <GenreMappingItem
                key={`${mapping.provider}-${mapping.externalId}`}
                mapping={mapping}
                genres={list}
                onChanged={changed}
              />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
