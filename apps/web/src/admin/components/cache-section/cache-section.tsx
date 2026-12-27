import './cache-section.scss';

import { useState } from 'react';
import { CatalogProvider } from '@filecab/contracts';
import { Select } from '@filecab/ui';
import { useTranslation } from '@filecab/library';
import { useAdminMutation } from '../../use-admin';
import { ActionButton } from '../action-button/action-button';
import { AdminError } from '../admin-error/admin-error';
import { ALL_PROVIDERS } from '../history-section/model-history-section';

/** Clears the search cache of one provider, or of all providers. */
export function CacheSection() {
  const { t } = useTranslation();
  const [provider, setProvider] = useState<string>(ALL_PROVIDERS);
  const clear = useAdminMutation((api, selected: string) =>
    api.clearCache(selected === ALL_PROVIDERS ? undefined : selected),
  );
  const target = provider === ALL_PROVIDERS ? t('adminAllProvidersInText') : provider;

  return (
    <div className="cache-section">
      <Select
        aria-label={t('catalogProvider')}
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
      <ActionButton
        label={t('adminClear')}
        disabled={clear.isPending}
        confirm={{
          title: t('adminClearTitle'),
          description: t('adminClearWarning', { provider: target }),
        }}
        onRun={() => clear.mutate(provider)}
      />
      {clear.data && (
        <p className="cache-section__result" role="status">
          {t('adminClearResult', { total: clear.data.searchPages })}
        </p>
      )}
      {clear.isError && <AdminError error={clear.error} />}
    </div>
  );
}
