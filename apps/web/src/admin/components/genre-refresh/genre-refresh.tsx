import './genre-refresh.scss';

import { useState } from 'react';
import { CatalogProvider, Locale } from '@filecab/contracts';
import { Button, Icon, IconName, Select } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { GENRE_REFRESH_PROVIDER_OPTIONS } from '../../models/genre-provider-options';
import { useAdminMutation, useAdminRefresh } from '../../use-admin';
import { AdminError } from '../admin-error/admin-error';
import type { GenreRefreshTarget } from './model-genre-refresh';

const LOCALE_OPTIONS = [
  { value: Locale.En, label: 'EN' },
  { value: Locale.Ru, label: 'RU' },
];

/** Refreshes the selected provider and locale, and shows the result. */
export function GenreRefresh() {
  const { t } = useTranslation();
  const [provider, setProvider] = useState(CatalogProvider.Tmdb);
  const [locale, setLocale] = useState(Locale.En);
  const invalidate = useAdminRefresh();
  const refresh = useAdminMutation(
    (api, target: GenreRefreshTarget) => api.refreshGenres(target.provider, target.locale),
    () => invalidate('genre-review', 'genres'),
  );
  const result = refresh.data;

  return (
    <div className="genre-refresh">
      <div className="genre-refresh__controls">
        <Select
          aria-label={t('adminRefreshProvider')}
          value={provider}
          options={GENRE_REFRESH_PROVIDER_OPTIONS}
          onValueChange={(value) => {
            setProvider(value);
            refresh.reset();
          }}
          disabled={refresh.isPending}
        />
        <Select
          aria-label={t('adminRefreshLanguage')}
          value={locale}
          options={LOCALE_OPTIONS}
          onValueChange={(value) => {
            setLocale(value);
            refresh.reset();
          }}
          disabled={refresh.isPending}
        />
        <Button
          className="fc-button--primary"
          disabled={refresh.isPending}
          onClick={() => refresh.mutate({ provider, locale })}
        >
          <Icon name={IconName.Refresh} />
          {t('refresh')}
        </Button>
      </div>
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
              {conflict.externalId} · {conflict.labels[refresh.variables.locale]} ·{' '}
              {conflict.proposedKey}
            </p>
          ))}
        </div>
      )}
      {refresh.isError && <AdminError error={refresh.error} />}
    </div>
  );
}
