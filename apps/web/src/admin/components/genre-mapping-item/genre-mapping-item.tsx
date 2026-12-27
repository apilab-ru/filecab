import './genre-mapping-item.scss';

import { GenreMappingAction, type GenreMappingReviewRequest } from '@filecab/contracts';
import { Button } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { useAdminMutation } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import { GenreMapControl } from '../genre-map-control/genre-map-control';
import { GenreSummary } from '../genre-summary/genre-summary';
import type { GenreMappingItemProps } from './model-genre-mapping-item';

/** Shows one unverified mapping with its review actions. */
export function GenreMappingItem({ mapping, genres, onChanged }: GenreMappingItemProps) {
  const { t } = useTranslation();
  const review = useAdminMutation(
    (api, request: GenreMappingReviewRequest) =>
      api.reviewGenreMapping(mapping.provider, mapping.externalId, request),
    (result) => onChanged(result.entriesStale),
  );

  return (
    <li className="genre-mapping-item">
      <GenreSummary
        provider={mapping.provider}
        externalId={mapping.externalId}
        labels={mapping.labels}
        genreId={mapping.genreId}
        genres={genres}
      />
      <div className="genre-mapping-item__actions">
        <Button
          disabled={review.isPending}
          onClick={() => review.mutate({ action: GenreMappingAction.Verify })}
        >
          {t('adminVerify')}
        </Button>
        <GenreMapControl
          genres={genres}
          currentGenreId={mapping.genreId}
          disabled={review.isPending}
          onMap={(genreKey) => review.mutate({ action: GenreMappingAction.Map, genreKey })}
        />
      </div>
      {review.isError && <AdminError error={review.error} />}
    </li>
  );
}
