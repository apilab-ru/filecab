import './genre-conflict-item.scss';

import { GenreConflictAction, type GenreConflictResolveRequest } from '@filecab/contracts';
import { Button } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { useAdminMutation } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import { GenreMapControl } from '../genre-map-control/genre-map-control';
import { GenreSummary } from '../genre-summary/genre-summary';
import { REASON_LABELS, type GenreConflictItemProps } from './model-genre-conflict-item';

/** Shows one mapping conflict with its resolve actions. */
export function GenreConflictItem({ conflict, genres, onChanged }: GenreConflictItemProps) {
  const { t } = useTranslation();
  const resolve = useAdminMutation(
    (api, request: GenreConflictResolveRequest) =>
      api.resolveGenreConflict(conflict.conflictId, request),
    (result) => onChanged(result.entriesStale),
  );

  return (
    <li className="genre-conflict-item">
      <GenreSummary
        provider={conflict.provider}
        externalId={conflict.externalId}
        labels={conflict.labels}
        genreId={conflict.currentGenreId}
        genres={genres}
      />
      <p className="genre-conflict-item__proposal">
        {t('adminProposedKey', { key: conflict.proposedKey })} · {t(REASON_LABELS[conflict.reason])}
      </p>
      <div className="genre-conflict-item__actions">
        <Button
          disabled={resolve.isPending || !conflict.currentGenreId}
          onClick={() => resolve.mutate({ action: GenreConflictAction.KeepCurrent })}
        >
          {t('adminKeepCurrent')}
        </Button>
        <Button
          disabled={resolve.isPending}
          onClick={() => resolve.mutate({ action: GenreConflictAction.AcceptProposed })}
        >
          {t('adminAcceptProposed')}
        </Button>
        <GenreMapControl
          genres={genres}
          currentGenreId={conflict.currentGenreId}
          suggestedKey={conflict.proposedKey}
          disabled={resolve.isPending}
          onMap={(genreKey) => resolve.mutate({ action: GenreConflictAction.Map, genreKey })}
        />
      </div>
      {resolve.isError && <AdminError error={resolve.error} />}
    </li>
  );
}
