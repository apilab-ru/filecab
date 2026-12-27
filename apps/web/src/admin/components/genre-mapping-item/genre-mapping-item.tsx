import './genre-mapping-item.scss';

import { useState } from 'react';
import { GenreMappingAction, type GenreMappingReviewRequest } from '@filecab/contracts';
import { Button } from '@filecab/ui';
import { useInterfacePreferences, useTranslation } from '@filecab/library';
import { useAdminMutation } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import { GenreCombobox } from '../genre-combobox/genre-combobox';
import type { GenreMappingItemProps } from './model-genre-mapping-item';

/** Shows one mapping with its provider identity and review actions. */
export function GenreMappingItem({ mapping, genres, onChanged }: GenreMappingItemProps) {
  const { t } = useTranslation();
  const { locale } = useInterfacePreferences();
  const [draft, setDraft] = useState<{ genreId: string; key: string }>();
  const review = useAdminMutation(
    (api, request: GenreMappingReviewRequest) =>
      api.reviewGenreMapping(mapping.provider, mapping.externalId, request),
    (result) => onChanged(result.entriesStale),
  );
  const currentKey = genres.find((genre) => genre.genreId === mapping.genreId)?.key ?? null;
  const draftKey = draft?.genreId === mapping.genreId ? draft.key : null;
  const hasDraft = draftKey !== null && genres.some((genre) => genre.key === draftKey);
  const picked = hasDraft ? draftKey : currentKey;
  const providerId = t('adminProviderGenreId', { id: mapping.externalId });
  const canMap = picked !== null && picked !== currentKey;
  const showError =
    review.isError &&
    (review.variables.action !== GenreMappingAction.Map ||
      (canMap && review.variables.genreKey === picked));

  if (draft && !hasDraft) setDraft(undefined);

  return (
    <>
      <tr>
        <td className="genre-mapping-item__cell" title={providerId} aria-description={providerId}>
          {mapping.provider}
        </td>
        <td className="genre-mapping-item__cell">{mapping.labels.en || '—'}</td>
        <td className="genre-mapping-item__cell">{mapping.labels.ru || '—'}</td>
        <td className="genre-mapping-item__cell genre-mapping-item__picker">
          <GenreCombobox
            genres={genres}
            value={picked}
            label={t('adminGenre')}
            unlistedLabel={mapping.labels[locale] || mapping.genreId}
            disabled={review.isPending || !genres.length}
            onChange={(key) => {
              setDraft({ genreId: mapping.genreId, key });
              review.reset();
            }}
          />
        </td>
        <td className="genre-mapping-item__cell">
          <div className="genre-mapping-item__actions">
            {canMap ? (
              <Button
                disabled={review.isPending}
                onClick={() => {
                  setDraft(undefined);
                  review.reset();
                }}
              >
                {t('Cancel')}
              </Button>
            ) : (
              <Button
                disabled={review.isPending || mapping.verified}
                onClick={() => review.mutate({ action: GenreMappingAction.Verify })}
              >
                {t(mapping.verified ? 'adminVerified' : 'adminVerify')}
              </Button>
            )}
            <Button
              className={canMap ? 'fc-button--primary' : undefined}
              disabled={review.isPending || !canMap}
              onClick={() =>
                picked && review.mutate({ action: GenreMappingAction.Map, genreKey: picked })
              }
            >
              {t('adminMap')}
            </Button>
          </div>
        </td>
      </tr>
      {showError && (
        <tr>
          <td className="genre-mapping-item__cell" colSpan={5}>
            <AdminError error={review.error} />
          </td>
        </tr>
      )}
    </>
  );
}
