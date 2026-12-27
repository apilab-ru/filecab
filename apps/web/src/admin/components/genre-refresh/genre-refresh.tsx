import './genre-refresh.scss';

import { Button } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { useAdminMutation, useAdminRefresh } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import type { GenreRefreshProps } from './model-genre-refresh';

/** Refreshes the genre list of one provider and locale, and shows the result. */
export function GenreRefresh({ provider, locale }: GenreRefreshProps) {
  const { t } = useTranslation();
  const invalidate = useAdminRefresh();
  const refresh = useAdminMutation(
    (api) => api.refreshGenres(provider, locale),
    () => invalidate('genre-review', 'genres'),
  );
  const result = refresh.data;

  return (
    <div className="genre-refresh">
      <Button disabled={refresh.isPending} onClick={() => refresh.mutate()}>
        {t('adminRefreshGenres', { provider, locale })}
      </Button>
      {result && (
        <div className="genre-refresh__result" role="status">
          <p className="genre-refresh__line">
            {t('adminRefreshResult', {
              imported: result.imported,
              unresolved: result.unresolved,
              conflicts: result.conflicts.length,
            })}
          </p>
          {result.conflicts.map((conflict) => (
            <p className="genre-refresh__line" key={conflict.conflictId}>
              {conflict.externalId} · {conflict.labels[locale]} · {conflict.proposedKey}
            </p>
          ))}
        </div>
      )}
      {refresh.isError && <AdminError error={refresh.error} />}
    </div>
  );
}
